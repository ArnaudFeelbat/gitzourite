use std::path::Path;

use serde::Serialize;

use super::commit;
use super::error::{GitError, GitErrorKind};
use super::runner::{Git, Reach};

const LOCAL_BRANCH_PREFIX: &str = "refs/heads/";
const REMOTE_BRANCH_PREFIX: &str = "refs/remotes/";
const TAG_PREFIX: &str = "refs/tags/";

/// Per ref: its full name, the sha it names, the commit an annotated tag
/// peels to (empty otherwise) and its type, and the ref it points to when
/// it is symbolic. Ref names hold no NUL nor newline (`check-ref-format`).
const REF_FORMAT: &str = "--format=%(refname)%00%(objectname)%00%(objecttype)%00%(*objectname)%00%(*objecttype)%00%(symref)";
const REF_FIELDS: usize = 6;

/// What HEAD points at, with the commit when there is one.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(tag = "kind", rename_all = "kebab-case")]
pub enum Head {
    /// A branch with at least one commit.
    Branch { name: String, sha: String },
    /// A commit, outside any branch.
    Detached { sha: String },
    /// A branch with no commit yet, as in a freshly initialised repository.
    Unborn { branch: String },
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum RefKind {
    LocalBranch,
    RemoteBranch,
    Tag,
}

/// A branch or tag the history graph labels a commit with.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Ref {
    pub kind: RefKind,
    /// The short name: `main`, `origin/main`, `v1.0`.
    pub name: String,
    /// The commit it names; an annotated tag's own object is peeled away.
    pub target: String,
}

/// HEAD and every branch and tag.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RepositoryRefs {
    pub head: Head,
    pub refs: Vec<Ref>,
}

/// HEAD and the local branches, remote branches and tags, in refname order.
/// Symbolic refs (`origin/HEAD`) and tags of anything but a commit are left
/// out: the graph has nothing to label with them.
pub fn read(git: &Git, dir: &Path) -> Result<RepositoryRefs, GitError> {
    let symbolic = git.output(dir, ["symbolic-ref", "-q", "HEAD"], Reach::Local)?;
    let sha = commit::verify(git, dir, "HEAD")?;
    let head = parse_head(symbolic.success.then_some(symbolic.stdout.as_str()), sha)?;
    let stdout = git.run(
        dir,
        [
            "for-each-ref",
            REF_FORMAT,
            "refs/heads",
            "refs/remotes",
            "refs/tags",
        ],
        Reach::Local,
    )?;
    Ok(RepositoryRefs {
        head,
        refs: parse_refs(&stdout)?,
    })
}

/// HEAD from `symbolic-ref -q HEAD` (the branch it names, if any) and the
/// commit it resolves to, if any.
fn parse_head(symbolic: Option<&str>, sha: Option<String>) -> Result<Head, GitError> {
    let branch = symbolic.map(|reference| {
        let reference = reference.trim();
        reference
            .strip_prefix(LOCAL_BRANCH_PREFIX)
            .unwrap_or(reference)
            .to_owned()
    });
    match (branch, sha) {
        (Some(name), Some(sha)) => Ok(Head::Branch { name, sha }),
        (Some(branch), None) => Ok(Head::Unborn { branch }),
        (None, Some(sha)) => Ok(Head::Detached { sha }),
        (None, None) => Err(GitError::new(
            GitErrorKind::Failed,
            "HEAD names neither a branch nor a commit",
        )),
    }
}

fn parse_refs(stdout: &str) -> Result<Vec<Ref>, GitError> {
    let mut refs = Vec::new();
    for line in stdout.lines() {
        let fields: Vec<&str> = line.split('\0').collect();
        let &[refname, sha, object_type, peeled_sha, peeled_type, symref] = fields.as_slice()
        else {
            return Err(GitError::new(
                GitErrorKind::Failed,
                format!("a ref line has not {REF_FIELDS} fields: {line}"),
            ));
        };
        if !symref.is_empty() {
            continue;
        }
        // for-each-ref peels an annotated tag to the end of a chain of tags.
        let target = match (object_type, peeled_type) {
            ("commit", _) => sha,
            ("tag", "commit") => peeled_sha,
            _ => continue,
        };
        let Some((kind, name)) = short_name(refname) else {
            continue;
        };
        refs.push(Ref {
            kind,
            name: name.to_owned(),
            target: target.to_owned(),
        });
    }
    Ok(refs)
}

/// The kind of a full ref name and its name without the namespace. Prefixes
/// are stripped by hand: `%(refname:short)` lengthens a name that is
/// ambiguous with another (`heads/v1`), which would change with the repo.
fn short_name(refname: &str) -> Option<(RefKind, &str)> {
    [
        (LOCAL_BRANCH_PREFIX, RefKind::LocalBranch),
        (REMOTE_BRANCH_PREFIX, RefKind::RemoteBranch),
        (TAG_PREFIX, RefKind::Tag),
    ]
    .into_iter()
    .find_map(|(prefix, kind)| refname.strip_prefix(prefix).map(|name| (kind, name)))
}

#[cfg(test)]
mod tests {
    use std::fs;

    use super::super::testing::git_in;
    use super::*;

    const COMMIT: &str = "1111111111111111111111111111111111111111";
    const TAG_OBJECT: &str = "2222222222222222222222222222222222222222";
    const TREE: &str = "3333333333333333333333333333333333333333";

    fn reference(kind: RefKind, name: &str, target: &str) -> Ref {
        Ref {
            kind,
            name: name.to_owned(),
            target: target.to_owned(),
        }
    }

    #[test]
    fn parses_branches_and_tags_peeling_annotated_ones() {
        let stdout = format!(
            "refs/heads/feat/x\0{COMMIT}\0commit\0\0\0\n\
             refs/remotes/origin/HEAD\0{COMMIT}\0commit\0\0\0refs/remotes/origin/main\n\
             refs/remotes/origin/main\0{COMMIT}\0commit\0\0\0\n\
             refs/tags/annotated\0{TAG_OBJECT}\0tag\0{COMMIT}\0commit\0\n\
             refs/tags/light\0{COMMIT}\0commit\0\0\0\n\
             refs/tags/of-a-tree\0{TREE}\0tree\0\0\0\n\
             refs/tags/annotated-tree\0{TAG_OBJECT}\0tag\0{TREE}\0tree\0\n"
        );

        let refs = parse_refs(&stdout).unwrap();

        assert_eq!(
            refs,
            [
                reference(RefKind::LocalBranch, "feat/x", COMMIT),
                reference(RefKind::RemoteBranch, "origin/main", COMMIT),
                reference(RefKind::Tag, "annotated", COMMIT),
                reference(RefKind::Tag, "light", COMMIT),
            ]
        );
    }

    #[test]
    fn refuses_a_ref_line_with_missing_fields() {
        assert_eq!(
            parse_refs("refs/heads/main\0abc\n").unwrap_err().kind,
            GitErrorKind::Failed
        );
    }

    #[test]
    fn parses_a_head_with_its_commit() {
        assert_eq!(
            parse_head(Some("refs/heads/main\n"), Some(COMMIT.to_owned())).unwrap(),
            Head::Branch {
                name: "main".to_owned(),
                sha: COMMIT.to_owned()
            }
        );
        assert_eq!(
            parse_head(None, Some(COMMIT.to_owned())).unwrap(),
            Head::Detached {
                sha: COMMIT.to_owned()
            }
        );
        assert_eq!(
            parse_head(Some("refs/heads/main\n"), None).unwrap(),
            Head::Unborn {
                branch: "main".to_owned()
            }
        );
        assert_eq!(
            parse_head(None, None).unwrap_err().kind,
            GitErrorKind::Failed
        );
    }

    #[test]
    fn serializes_refs_with_kebab_case_kinds() {
        let refs = RepositoryRefs {
            head: Head::Branch {
                name: "main".to_owned(),
                sha: COMMIT.to_owned(),
            },
            refs: vec![reference(RefKind::RemoteBranch, "origin/main", COMMIT)],
        };

        assert_eq!(
            serde_json::to_value(refs).unwrap(),
            serde_json::json!({
                "head": { "kind": "branch", "name": "main", "sha": COMMIT },
                "refs": [{ "kind": "remote-branch", "name": "origin/main", "target": COMMIT }],
            })
        );
    }

    // Integration: real git in temporary folders.

    fn git() -> Git {
        Git::locate().unwrap()
    }

    #[test]
    fn reads_an_empty_repository_as_an_unborn_head() {
        let dir = tempfile::tempdir().unwrap();
        git_in(dir.path(), &["init", "-q"]);

        let refs = read(&git(), dir.path()).unwrap();

        assert_eq!(
            refs,
            RepositoryRefs {
                head: Head::Unborn {
                    branch: "main".to_owned()
                },
                refs: Vec::new(),
            }
        );
    }

    #[test]
    fn reads_remote_branches_and_tags_of_a_clone() {
        let dir = tempfile::tempdir().unwrap();
        let source = dir.path().join("source");
        fs::create_dir(&source).unwrap();
        git_in(&source, &["init", "-q"]);
        git_in(&source, &["commit", "-q", "--allow-empty", "-m", "first"]);
        git_in(&source, &["tag", "-a", "v1", "-m", "version one"]);
        git_in(&source, &["tag", "-a", "v1-again", "-m", "nested", "v1"]);
        git_in(&source, &["tag", "light"]);
        let sha = git_in(&source, &["rev-parse", "HEAD"]).trim().to_owned();
        let clone = dir.path().join("clone");
        git_in(
            dir.path(),
            &[
                "clone",
                "-q",
                source.to_str().unwrap(),
                clone.to_str().unwrap(),
            ],
        );
        git_in(&clone, &["checkout", "-q", "-b", "feat/x"]);

        let refs = read(&git(), &clone).unwrap();

        assert_eq!(
            refs.head,
            Head::Branch {
                name: "feat/x".to_owned(),
                sha: sha.clone()
            }
        );
        assert_eq!(
            refs.refs,
            [
                reference(RefKind::LocalBranch, "feat/x", &sha),
                reference(RefKind::LocalBranch, "main", &sha),
                reference(RefKind::RemoteBranch, "origin/main", &sha),
                reference(RefKind::Tag, "light", &sha),
                reference(RefKind::Tag, "v1", &sha),
                reference(RefKind::Tag, "v1-again", &sha),
            ]
        );
    }

    #[test]
    fn reads_a_detached_head() {
        let dir = tempfile::tempdir().unwrap();
        git_in(dir.path(), &["init", "-q"]);
        git_in(
            dir.path(),
            &["commit", "-q", "--allow-empty", "-m", "first"],
        );
        let sha = git_in(dir.path(), &["rev-parse", "HEAD"]).trim().to_owned();
        git_in(dir.path(), &["checkout", "-q", "--detach"]);

        assert_eq!(
            read(&git(), dir.path()).unwrap().head,
            Head::Detached { sha }
        );
    }
}

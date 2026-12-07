use std::path::Path;

use serde::Serialize;

use super::branches;
use super::commit;
use super::error::{GitError, GitErrorKind};
use super::runner::{Git, Reach};

const LOCAL_BRANCH_PREFIX: &str = "refs/heads/";
const REMOTE_BRANCH_PREFIX: &str = "refs/remotes/";
pub(crate) const TAG_PREFIX: &str = "refs/tags/";

/// Per ref: its full name, the sha it names, the commit an annotated tag
/// peels to (empty otherwise) and its type, the ref it points to when it is
/// symbolic, then a local branch's upstream (empty for any other ref): the
/// remote-tracking ref, the remote's name, the branch's name on the remote,
/// and `gone` when the remote-tracking ref no longer exists. Ref names hold
/// no NUL nor newline (`check-ref-format`).
const REF_FORMAT: &str = "--format=%(refname)%00%(objectname)%00%(objecttype)%00%(*objectname)%00%(*objecttype)%00%(symref)%00%(upstream)%00%(upstream:remotename)%00%(upstream:remoteref)%00%(upstream:track,nobracket)";
const REF_FIELDS: usize = 10;
/// What `%(upstream:track,nobracket)` says of an upstream pruned away.
const UPSTREAM_GONE: &str = "gone";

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

/// The remote branch a local branch tracks: `origin` and `feat/x`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RefUpstream {
    /// The remote's name, or `.` when the upstream is a local branch.
    pub remote: String,
    /// The branch's name without the remote.
    pub name: String,
}

/// A branch or tag the history graph labels a commit with. `target` is the
/// commit it names; an annotated tag's own object is peeled away.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(tag = "kind", rename_all = "kebab-case")]
pub enum Ref {
    LocalBranch {
        /// `main`, `feat/x`.
        name: String,
        target: String,
        /// None when it tracks nothing, or when what it tracked is gone:
        /// there is nothing left there to pull from or push to as is.
        upstream: Option<RefUpstream>,
    },
    RemoteBranch {
        /// The short name: `origin/feat/x`.
        name: String,
        target: String,
        /// `origin`.
        remote: String,
        /// The branch's name on the remote: `feat/x`.
        branch: String,
    },
    Tag {
        /// `v1.0`.
        name: String,
        target: String,
    },
}

/// The namespace a full ref name stands in.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum RefKind {
    LocalBranch,
    RemoteBranch,
    Tag,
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
    let remotes = branches::remote_names(git, dir)?;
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
        refs: parse_refs(&stdout, &remotes)?,
    })
}

/// The tags alone, in refname order, as `read` lists them: one parser for
/// the graph's labels and the sidebar's tags.
pub fn read_tags(git: &Git, dir: &Path) -> Result<Vec<Ref>, GitError> {
    let stdout = git.run(dir, ["for-each-ref", REF_FORMAT, "refs/tags"], Reach::Local)?;
    // A tag line has no remote branch to split: no remote names are needed.
    parse_refs(&stdout, &[])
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

/// The refs of `REF_FORMAT`'s lines; `remotes` are the remotes' names, to
/// split a remote branch's name where its remote's name ends.
fn parse_refs(stdout: &str, remotes: &[String]) -> Result<Vec<Ref>, GitError> {
    let mut refs = Vec::new();
    for line in stdout.lines() {
        let fields: Vec<&str> = line.split('\0').collect();
        let &[
            refname,
            sha,
            object_type,
            peeled_sha,
            peeled_type,
            symref,
            upstream,
            upstream_remote,
            remote_ref,
            track,
        ] = fields.as_slice()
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
        let (name, target) = (name.to_owned(), target.to_owned());
        refs.push(match kind {
            RefKind::LocalBranch => Ref::LocalBranch {
                name,
                target,
                upstream: (!upstream.is_empty() && track != UPSTREAM_GONE).then(|| RefUpstream {
                    remote: upstream_remote.to_owned(),
                    name: branches::upstream_branch_name(upstream, upstream_remote, remote_ref)
                        .to_owned(),
                }),
            },
            RefKind::RemoteBranch => {
                // A ref whose name cannot be split has no branch to label.
                let Some((remote, branch)) = branches::split_remote(&name, remotes) else {
                    continue;
                };
                let (remote, branch) = (remote.to_owned(), branch.to_owned());
                Ref::RemoteBranch {
                    name,
                    target,
                    remote,
                    branch,
                }
            }
            RefKind::Tag => Ref::Tag { name, target },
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

    /// No upstream: the four last fields of a ref line, empty.
    const NO_UPSTREAM: &str = "\0\0\0";

    fn local(name: &str, target: &str, upstream: Option<(&str, &str)>) -> Ref {
        Ref::LocalBranch {
            name: name.to_owned(),
            target: target.to_owned(),
            upstream: upstream.map(|(remote, name)| RefUpstream {
                remote: remote.to_owned(),
                name: name.to_owned(),
            }),
        }
    }

    fn remote(remote: &str, branch: &str, target: &str) -> Ref {
        Ref::RemoteBranch {
            name: format!("{remote}/{branch}"),
            target: target.to_owned(),
            remote: remote.to_owned(),
            branch: branch.to_owned(),
        }
    }

    fn tag(name: &str, target: &str) -> Ref {
        Ref::Tag {
            name: name.to_owned(),
            target: target.to_owned(),
        }
    }

    fn remotes(names: &[&str]) -> Vec<String> {
        names.iter().map(|name| (*name).to_owned()).collect()
    }

    #[test]
    fn parses_branches_and_tags_peeling_annotated_ones() {
        let stdout = format!(
            "refs/heads/feat/x\0{COMMIT}\0commit\0\0\0{NO_UPSTREAM}\0\n\
             refs/remotes/origin/HEAD\0{COMMIT}\0commit\0\0\0refs/remotes/origin/main{NO_UPSTREAM}\0\n\
             refs/remotes/origin/main\0{COMMIT}\0commit\0\0\0{NO_UPSTREAM}\0\n\
             refs/tags/annotated\0{TAG_OBJECT}\0tag\0{COMMIT}\0commit\0{NO_UPSTREAM}\0\n\
             refs/tags/light\0{COMMIT}\0commit\0\0\0{NO_UPSTREAM}\0\n\
             refs/tags/of-a-tree\0{TREE}\0tree\0\0\0{NO_UPSTREAM}\0\n\
             refs/tags/annotated-tree\0{TAG_OBJECT}\0tag\0{TREE}\0tree\0{NO_UPSTREAM}\0\n"
        );

        let refs = parse_refs(&stdout, &remotes(&["origin"])).unwrap();

        assert_eq!(
            refs,
            [
                local("feat/x", COMMIT, None),
                remote("origin", "main", COMMIT),
                tag("annotated", COMMIT),
                tag("light", COMMIT),
            ]
        );
    }

    #[test]
    fn parses_upstreams_leaving_out_a_gone_one() {
        let stdout = format!(
            "refs/heads/main\0{COMMIT}\0commit\0\0\0\0refs/remotes/origin/main\0origin\0refs/heads/main\0ahead 1\n\
             refs/heads/doomed\0{COMMIT}\0commit\0\0\0\0refs/remotes/origin/doomed\0origin\0refs/heads/doomed\0gone\n\
             refs/heads/topic\0{COMMIT}\0commit\0\0\0\0refs/heads/main\0.\0refs/heads/main\0\n"
        );

        let refs = parse_refs(&stdout, &remotes(&["origin"])).unwrap();

        assert_eq!(
            refs,
            [
                local("main", COMMIT, Some(("origin", "main"))),
                local("doomed", COMMIT, None),
                local("topic", COMMIT, Some((".", "main"))),
            ]
        );
    }

    #[test]
    fn splits_a_remote_branch_where_its_remote_name_ends() {
        let stdout = format!("refs/remotes/team/a/feat/x\0{COMMIT}\0commit\0\0\0{NO_UPSTREAM}\0\n");

        let refs = parse_refs(&stdout, &remotes(&["team", "team/a"])).unwrap();

        assert_eq!(refs, [remote("team/a", "feat/x", COMMIT)]);
    }

    #[test]
    fn refuses_a_ref_line_with_missing_fields() {
        assert_eq!(
            parse_refs("refs/heads/main\0abc\n", &[]).unwrap_err().kind,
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
            refs: vec![
                local("main", COMMIT, Some(("origin", "main"))),
                remote("origin", "main", COMMIT),
                tag("v1", COMMIT),
            ],
        };

        assert_eq!(
            serde_json::to_value(refs).unwrap(),
            serde_json::json!({
                "head": { "kind": "branch", "name": "main", "sha": COMMIT },
                "refs": [
                    {
                        "kind": "local-branch",
                        "name": "main",
                        "target": COMMIT,
                        "upstream": { "remote": "origin", "name": "main" },
                    },
                    {
                        "kind": "remote-branch",
                        "name": "origin/main",
                        "target": COMMIT,
                        "remote": "origin",
                        "branch": "main",
                    },
                    { "kind": "tag", "name": "v1", "target": COMMIT },
                ],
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
                local("feat/x", &sha, None),
                local("main", &sha, Some(("origin", "main"))),
                remote("origin", "main", &sha),
                tag("light", &sha),
                tag("v1", &sha),
                tag("v1-again", &sha),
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

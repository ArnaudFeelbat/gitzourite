use std::path::Path;

use serde::{Deserialize, Serialize};

use super::branches;
use super::error::{GitError, GitErrorKind, classify_stderr};
use super::refs::{self, Ref, TAG_PREFIX};
use super::remote::{DEFAULT_REMOTE, deletion_failure};
use super::runner::{Git, Reach};

/// A local tag and the commit it names, an annotated tag peeled.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Tag {
    /// `v1.0`.
    pub name: String,
    pub target: String,
}

/// Where a tag is deleted: here, on `origin`, or both.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum TagPlace {
    Local,
    Origin,
    Everywhere,
}

/// The local tags, in refname order, read as the graph reads them: a tag of
/// anything but a commit is left out.
pub fn list(git: &Git, dir: &Path) -> Result<Vec<Tag>, GitError> {
    Ok(tags_of(refs::read_tags(git, dir)?))
}

fn tags_of(refs: Vec<Ref>) -> Vec<Tag> {
    refs.into_iter()
        .filter_map(|reference| match reference {
            Ref::Tag { name, target } => Some(Tag { name, target }),
            Ref::LocalBranch { .. } | Ref::RemoteBranch { .. } => None,
        })
        .collect()
}

/// Deletes the tag `name` where asked. On `origin`, with the user's own
/// credentials, as a push, and only once `origin` was seen to hold it: by
/// its full ref git would "delete" a tag the remote lacks without a word.
/// Both places: `origin` first, so a refusal there leaves everything as it
/// was; the local tag must exist before anything is sent.
pub fn delete(git: &Git, dir: &Path, name: &str, place: TagPlace) -> Result<(), GitError> {
    validate_name(git, dir, name)?;
    if place != TagPlace::Origin {
        require_local_tag(git, dir, name)?;
    }
    if place != TagPlace::Local {
        delete_on_origin(git, dir, name)?;
    }
    if place != TagPlace::Origin {
        // After `--`, the name is never read as an option.
        git.run(dir, ["tag", "-d", "--", name], Reach::Local)?;
    }
    Ok(())
}

/// Refuses a name `git check-ref-format` would not take after `refs/tags/`.
fn validate_name(git: &Git, dir: &Path, name: &str) -> Result<(), GitError> {
    let invalid = || {
        GitError::new(
            GitErrorKind::InvalidTagName,
            format!("{name:?} is not a valid tag name"),
        )
    };
    // No tag the app lists starts with a dash; refusing it here also keeps
    // git from ever reading the name as an option.
    if name.is_empty() || name.starts_with('-') {
        return Err(invalid());
    }
    let full = format!("{TAG_PREFIX}{name}");
    let output = git.output(dir, ["check-ref-format", full.as_str()], Reach::Local)?;
    if output.success {
        return Ok(());
    }
    Err(invalid().with_details(output.stderr))
}

fn require_local_tag(git: &Git, dir: &Path, name: &str) -> Result<(), GitError> {
    let full = format!("{TAG_PREFIX}{name}");
    let output = git.output(
        dir,
        ["show-ref", "--verify", "--quiet", full.as_str()],
        Reach::Local,
    )?;
    if output.success {
        return Ok(());
    }
    // show-ref exits 1 in silence for a ref it does not find; anything said
    // is about the repository.
    if !output.stderr.trim().is_empty() {
        return Err(
            GitError::new(classify_stderr(&output.stderr), "git show-ref failed")
                .with_details(output.stderr),
        );
    }
    Err(GitError::new(
        GitErrorKind::NotFound,
        format!("there is no tag {name}"),
    ))
}

fn delete_on_origin(git: &Git, dir: &Path, name: &str) -> Result<(), GitError> {
    if !branches::remote_names(git, dir)?
        .iter()
        .any(|remote| remote == DEFAULT_REMOTE)
    {
        return Err(GitError::new(
            GitErrorKind::NoRemote,
            format!("there is no {DEFAULT_REMOTE} remote"),
        ));
    }
    let full = format!("{TAG_PREFIX}{name}");
    let listed = git.output(
        dir,
        [
            "ls-remote",
            "--tags",
            "--refs",
            DEFAULT_REMOTE,
            full.as_str(),
        ],
        Reach::Network,
    )?;
    if !listed.success {
        return Err(
            GitError::new(classify_stderr(&listed.stderr), "git ls-remote failed")
                .with_details(listed.stderr),
        );
    }
    if !lists_ref(&listed.stdout, &full) {
        return Err(GitError::new(
            GitErrorKind::NotOnRemote,
            format!("{DEFAULT_REMOTE} has no tag {name}"),
        ));
    }
    // The full ref, so a branch of the same name is never the one deleted;
    // nothing after `--end-of-options` is read as an option.
    let output = git.output(
        dir,
        [
            "push",
            "--porcelain",
            "--delete",
            "--end-of-options",
            DEFAULT_REMOTE,
            full.as_str(),
        ],
        Reach::Network,
    )?;
    if output.success {
        return Ok(());
    }
    Err(deletion_failure(
        &output.stdout,
        &output.stderr,
        DEFAULT_REMOTE,
        name,
    ))
}

/// Whether `ls-remote` output (`<sha>\t<ref>` lines) names `full` itself: a
/// pattern also matches the refs it ends, as `refs/tags/x/refs/tags/v1`.
fn lists_ref(stdout: &str, full: &str) -> bool {
    stdout
        .lines()
        .filter_map(|line| line.split_once('\t'))
        .any(|(_, reference)| reference == full)
}

#[cfg(test)]
mod tests {
    use std::path::PathBuf;

    use super::super::testing::{commit_file, git_in, origin_with_clone};
    use super::*;

    const COMMIT: &str = "1111111111111111111111111111111111111111";

    fn git() -> Git {
        Git::locate().unwrap()
    }

    #[test]
    fn keeps_only_the_tags_of_the_refs() {
        let refs = vec![
            Ref::LocalBranch {
                name: "main".to_owned(),
                target: COMMIT.to_owned(),
                upstream: None,
            },
            Ref::Tag {
                name: "v1".to_owned(),
                target: COMMIT.to_owned(),
            },
        ];

        assert_eq!(
            tags_of(refs),
            [Tag {
                name: "v1".to_owned(),
                target: COMMIT.to_owned()
            }]
        );
    }

    #[test]
    fn finds_only_the_exact_ref_in_ls_remote_output() {
        let stdout = format!("{COMMIT}\trefs/tags/x/refs/tags/v1\n{COMMIT}\trefs/tags/v10\n");

        assert!(!lists_ref(&stdout, "refs/tags/v1"));
        assert!(lists_ref(
            &format!("{stdout}{COMMIT}\trefs/tags/v1\n"),
            "refs/tags/v1"
        ));
        assert!(!lists_ref("", "refs/tags/v1"));
    }

    #[test]
    fn serializes_a_tag_and_reads_the_places_in_kebab_case() {
        let tag = Tag {
            name: "v1".to_owned(),
            target: COMMIT.to_owned(),
        };
        let places: Vec<TagPlace> =
            serde_json::from_value(serde_json::json!(["local", "origin", "everywhere"])).unwrap();

        assert_eq!(
            serde_json::to_value(tag).unwrap(),
            serde_json::json!({ "name": "v1", "target": COMMIT })
        );
        assert_eq!(
            places,
            [TagPlace::Local, TagPlace::Origin, TagPlace::Everywhere]
        );
    }

    // Integration: a local bare repository stands for origin.

    /// The origin and a clone whose `v1` (lightweight) and `v2` (annotated)
    /// are on both, and whose `local-only` was never pushed.
    fn tagged(dir: &Path) -> (PathBuf, PathBuf) {
        let (origin, clone) = origin_with_clone(dir);
        git_in(&clone, &["tag", "v1"]);
        commit_file(&clone, "second.txt", "2\n", "second");
        git_in(&clone, &["tag", "-a", "v2", "-m", "version two"]);
        git_in(&clone, &["push", "-q", "origin", "main", "v1", "v2"]);
        git_in(&clone, &["tag", "local-only"]);
        (origin, clone)
    }

    fn tag_names(dir: &Path) -> Vec<String> {
        git_in(dir, &["tag", "--list"])
            .lines()
            .map(str::to_owned)
            .collect()
    }

    #[test]
    fn lists_the_local_tags_peeling_annotated_ones() {
        let dir = tempfile::tempdir().unwrap();
        let (_, clone) = tagged(dir.path());
        let head = git_in(&clone, &["rev-parse", "HEAD"]).trim().to_owned();
        let first = git_in(&clone, &["rev-parse", "HEAD~"]).trim().to_owned();

        let tags = list(&git(), &clone).unwrap();

        let tag = |name: &str, target: &str| Tag {
            name: name.to_owned(),
            target: target.to_owned(),
        };
        assert_eq!(
            tags,
            [
                tag("local-only", &head),
                tag("v1", &first),
                tag("v2", &head)
            ]
        );
    }

    #[test]
    fn lists_no_tag_in_a_repository_without_any() {
        let dir = tempfile::tempdir().unwrap();
        git_in(dir.path(), &["init", "-q"]);

        assert_eq!(list(&git(), dir.path()).unwrap(), []);
    }

    #[test]
    fn deletes_a_tag_locally_only() {
        let dir = tempfile::tempdir().unwrap();
        let (origin, clone) = tagged(dir.path());

        delete(&git(), &clone, "v2", TagPlace::Local).unwrap();

        assert_eq!(tag_names(&clone), ["local-only", "v1"]);
        assert_eq!(tag_names(&origin), ["v1", "v2"]);
    }

    #[test]
    fn deletes_a_tag_on_origin_only() {
        let dir = tempfile::tempdir().unwrap();
        let (origin, clone) = tagged(dir.path());

        delete(&git(), &clone, "v1", TagPlace::Origin).unwrap();

        assert_eq!(tag_names(&origin), ["v2"]);
        assert_eq!(tag_names(&clone), ["local-only", "v1", "v2"]);
    }

    #[test]
    fn deletes_a_tag_on_origin_and_locally() {
        let dir = tempfile::tempdir().unwrap();
        let (origin, clone) = tagged(dir.path());

        delete(&git(), &clone, "v2", TagPlace::Everywhere).unwrap();

        assert_eq!(tag_names(&origin), ["v1"]);
        assert_eq!(tag_names(&clone), ["local-only", "v1"]);
    }

    #[test]
    fn deletes_the_tag_on_origin_not_a_branch_of_the_same_name() {
        let dir = tempfile::tempdir().unwrap();
        let (origin, clone) = tagged(dir.path());
        git_in(&clone, &["push", "-q", "origin", "main:refs/heads/v1"]);

        delete(&git(), &clone, "v1", TagPlace::Origin).unwrap();

        assert_eq!(tag_names(&origin), ["v2"]);
        assert_eq!(git_in(&origin, &["branch", "--list", "v1"]).trim(), "v1");
    }

    #[test]
    fn reports_a_tag_origin_lacks_and_deletes_nothing() {
        let dir = tempfile::tempdir().unwrap();
        let (_, clone) = tagged(dir.path());

        for place in [TagPlace::Origin, TagPlace::Everywhere] {
            let error = delete(&git(), &clone, "local-only", place).unwrap_err();
            assert_eq!(error.kind, GitErrorKind::NotOnRemote, "{place:?}");
        }
        assert_eq!(tag_names(&clone), ["local-only", "v1", "v2"]);
    }

    #[test]
    fn reports_a_missing_local_tag_before_sending_anything() {
        let dir = tempfile::tempdir().unwrap();
        let (origin, clone) = tagged(dir.path());
        git_in(&clone, &["tag", "-d", "v1"]);

        for place in [TagPlace::Local, TagPlace::Everywhere] {
            let error = delete(&git(), &clone, "v1", place).unwrap_err();
            assert_eq!(error.kind, GitErrorKind::NotFound, "{place:?}");
        }
        assert_eq!(tag_names(&origin), ["v1", "v2"]);
    }

    #[test]
    fn needs_an_origin_to_delete_there() {
        let dir = tempfile::tempdir().unwrap();
        let (_, clone) = tagged(dir.path());
        git_in(&clone, &["remote", "rename", "origin", "upstream"]);

        let error = delete(&git(), &clone, "v1", TagPlace::Everywhere).unwrap_err();

        assert_eq!(error.kind, GitErrorKind::NoRemote);
        assert_eq!(tag_names(&clone), ["local-only", "v1", "v2"]);
    }

    #[test]
    fn refuses_names_git_would_read_as_options_or_refuse() {
        let dir = tempfile::tempdir().unwrap();
        let (_, clone) = tagged(dir.path());

        for name in ["--all", "-d", "", "a..b", "v1^", "with space"] {
            let error = delete(&git(), &clone, name, TagPlace::Local).unwrap_err();
            assert_eq!(error.kind, GitErrorKind::InvalidTagName, "{name:?}");
        }
        assert_eq!(tag_names(&clone), ["local-only", "v1", "v2"]);
    }

    #[test]
    fn reports_a_deletion_origin_refuses_as_rejected_and_keeps_the_local_tag() {
        let dir = tempfile::tempdir().unwrap();
        let (origin, clone) = tagged(dir.path());
        let hook = origin.join("hooks").join("pre-receive");
        std::fs::write(&hook, "#!/bin/sh\necho 'tags are protected' >&2\nexit 1\n").unwrap();
        let mut permissions = std::fs::metadata(&hook).unwrap().permissions();
        std::os::unix::fs::PermissionsExt::set_mode(&mut permissions, 0o755);
        std::fs::set_permissions(&hook, permissions).unwrap();

        let error = delete(&git(), &clone, "v1", TagPlace::Everywhere).unwrap_err();

        assert_eq!(error.kind, GitErrorKind::Rejected);
        assert!(error.details.unwrap().contains("[remote rejected]"));
        assert_eq!(tag_names(&origin), ["v1", "v2"]);
        assert_eq!(tag_names(&clone), ["local-only", "v1", "v2"]);
    }

    #[test]
    fn reports_an_unreachable_origin_from_its_stderr() {
        let dir = tempfile::tempdir().unwrap();
        let (_, clone) = tagged(dir.path());
        let missing = dir.path().join("gone.git");
        git_in(
            &clone,
            &["remote", "set-url", "origin", missing.to_str().unwrap()],
        );

        let error = delete(&git(), &clone, "v1", TagPlace::Origin).unwrap_err();

        assert_eq!(error.kind, GitErrorKind::InvalidUrl);
        assert!(error.details.is_some());
    }
}

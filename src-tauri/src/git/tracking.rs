//! Sets or unsets the upstream a local branch tracks: `git branch -u` and
//! `git branch --unset-upstream`.

use std::path::Path;

use serde::Deserialize;

use super::branches::{self, REMOTE_BRANCH_PREFIX};
use super::error::{GitError, GitErrorKind, classify_stderr};
use super::runner::{Git, Reach};

/// How git says, under `LC_ALL=C`, that a branch has no upstream to unset.
const NO_UPSTREAM: &str = "has no upstream information";

/// The remote branch a local branch is to track: `origin`, `feat/x`.
#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpstreamTarget {
    pub remote: String,
    pub name: String,
}

/// Makes the local branch `name` track `upstream`, or track nothing when it
/// is `None`. Only a remote-tracking branch that exists here is accepted, by
/// its full ref, so a tag or a local branch of the same name is never
/// picked. Unsetting the upstream of a branch that has none changes nothing.
pub fn set_upstream(
    git: &Git,
    dir: &Path,
    name: &str,
    upstream: Option<&UpstreamTarget>,
) -> Result<(), GitError> {
    branches::validate_name(git, dir, name)?;
    branches::require_local_branch(git, dir, name)?;
    match upstream {
        Some(target) => track(git, dir, name, target),
        None => untrack(git, dir, name),
    }
}

fn track(git: &Git, dir: &Path, name: &str, target: &UpstreamTarget) -> Result<(), GitError> {
    let UpstreamTarget {
        remote,
        name: remote_name,
    } = target;
    if !branches::remote_names(git, dir)?.contains(remote) {
        return Err(GitError::new(
            GitErrorKind::NotFound,
            format!("there is no remote {remote}"),
        ));
    }
    branches::validate_name(git, dir, remote_name)?;
    let tracking = format!("{REMOTE_BRANCH_PREFIX}{remote}/{remote_name}");
    if !branches::ref_exists(git, dir, &tracking)? {
        return Err(GitError::new(
            GitErrorKind::NotFound,
            format!("there is no remote branch {remote}/{remote_name}"),
        ));
    }
    let option = format!("--set-upstream-to={tracking}");
    let output = git.output(dir, ["branch", option.as_str(), "--", name], Reach::Local)?;
    if output.success {
        return Ok(());
    }
    Err(GitError::new(
        classify_stderr(&output.stderr),
        format!("git branch --set-upstream-to {remote}/{remote_name} {name} failed"),
    )
    .with_details(output.stderr))
}

fn untrack(git: &Git, dir: &Path, name: &str) -> Result<(), GitError> {
    let output = git.output(
        dir,
        ["branch", "--unset-upstream", "--", name],
        Reach::Local,
    )?;
    if output.success || output.stderr.contains(NO_UPSTREAM) {
        return Ok(());
    }
    Err(GitError::new(
        classify_stderr(&output.stderr),
        format!("git branch --unset-upstream {name} failed"),
    )
    .with_details(output.stderr))
}

#[cfg(test)]
mod tests {
    use super::super::testing::{commit_file, git_in, origin_with_clone};
    use super::*;

    fn git() -> Git {
        Git::locate().unwrap()
    }

    fn origin(name: &str) -> UpstreamTarget {
        UpstreamTarget {
            remote: "origin".to_owned(),
            name: name.to_owned(),
        }
    }

    fn upstream_of(dir: &Path, name: &str) -> Option<String> {
        let output = std::process::Command::new("git")
            .arg("-C")
            .arg(dir)
            .args(["rev-parse", "--abbrev-ref", &format!("{name}@{{upstream}}")])
            .output()
            .unwrap();
        output
            .status
            .success()
            .then(|| String::from_utf8(output.stdout).unwrap().trim().to_owned())
    }

    #[test]
    fn reads_an_upstream_target_from_the_front_end() {
        let target: UpstreamTarget =
            serde_json::from_value(serde_json::json!({ "remote": "origin", "name": "feat/x" }))
                .unwrap();

        assert_eq!(target, origin("feat/x"));
    }

    #[test]
    fn sets_then_unsets_the_upstream_of_a_branch() {
        let dir = tempfile::tempdir().unwrap();
        let (_, clone) = origin_with_clone(dir.path());
        git_in(&clone, &["switch", "-q", "-c", "feat/x"]);
        commit_file(&clone, "x.txt", "x\n", "feature");
        git_in(&clone, &["push", "-q", "origin", "feat/x"]);
        git_in(&clone, &["branch", "-q", "local"]);

        set_upstream(&git(), &clone, "local", Some(&origin("feat/x"))).unwrap();
        assert_eq!(
            upstream_of(&clone, "local").as_deref(),
            Some("origin/feat/x")
        );

        set_upstream(&git(), &clone, "local", None).unwrap();
        assert_eq!(upstream_of(&clone, "local"), None);

        // Nothing left to unset: still fine.
        set_upstream(&git(), &clone, "local", None).unwrap();
    }

    #[test]
    fn tracks_the_remote_branch_even_where_a_tag_shares_its_name() {
        let dir = tempfile::tempdir().unwrap();
        let (_, clone) = origin_with_clone(dir.path());
        git_in(&clone, &["tag", "origin/main"]);
        git_in(&clone, &["branch", "-q", "local"]);

        set_upstream(&git(), &clone, "local", Some(&origin("main"))).unwrap();

        assert_eq!(
            git_in(&clone, &["config", "--get", "branch.local.merge"]).trim(),
            "refs/heads/main"
        );
        assert_eq!(
            git_in(&clone, &["config", "--get", "branch.local.remote"]).trim(),
            "origin"
        );
    }

    #[test]
    fn refuses_a_missing_remote_branch_remote_or_local_branch() {
        let dir = tempfile::tempdir().unwrap();
        let (_, clone) = origin_with_clone(dir.path());

        let no_branch = set_upstream(&git(), &clone, "main", Some(&origin("nope"))).unwrap_err();
        let no_remote = set_upstream(
            &git(),
            &clone,
            "main",
            Some(&UpstreamTarget {
                remote: "elsewhere".to_owned(),
                name: "main".to_owned(),
            }),
        )
        .unwrap_err();
        let no_local = set_upstream(&git(), &clone, "nope", None).unwrap_err();
        let invalid = set_upstream(&git(), &clone, "main", Some(&origin("-x"))).unwrap_err();

        assert_eq!(no_branch.kind, GitErrorKind::NotFound);
        assert_eq!(no_remote.kind, GitErrorKind::NotFound);
        assert_eq!(no_local.kind, GitErrorKind::NotFound);
        assert_eq!(invalid.kind, GitErrorKind::InvalidBranchName);
        assert_eq!(upstream_of(&clone, "main").as_deref(), Some("origin/main"));
    }
}

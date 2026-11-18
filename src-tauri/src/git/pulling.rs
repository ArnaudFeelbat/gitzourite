//! Pulling: the branch checked out from its upstream, or a remote branch
//! into a local one.

use std::path::Path;

use serde::Deserialize;

use super::branches::{self, LOCAL_BRANCH_PREFIX};
use super::commit;
use super::error::{GitError, GitErrorKind};
use super::integration::{self, NO_EDITOR, Outcome};
use super::operation;
use super::remote;
use super::runner::{Git, Reach};

/// How the commits pulled are brought into the branch.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum PullMode {
    /// A fast-forward when possible, else a merge commit.
    Merge,
    /// The branch's own commits replayed on top of the ones pulled.
    Rebase,
    /// Only a fast-forward; a branch with commits of its own is refused.
    FastForward,
}

impl PullMode {
    /// Each mode spelled out in full, so `pull.rebase`, `pull.ff` and
    /// `merge.ff` play no part. `--no-autostash`: local changes are refused
    /// rather than stashed and replayed, which could stop on them.
    fn flags(self) -> &'static [&'static str] {
        match self {
            Self::Merge => &["--no-rebase", "--ff", "--no-edit", "--no-autostash"],
            Self::Rebase => &["--rebase", "--no-autostash"],
            Self::FastForward => &["--no-rebase", "--ff-only", "--no-autostash"],
        }
    }
}

/// Pulls the branch checked out from its upstream. `UpToDate` when HEAD
/// did not move; `Conflicted` when the merge or the rebase stopped.
pub fn pull_current(git: &Git, dir: &Path, mode: PullMode) -> Result<Outcome, GitError> {
    let Some(branch) = branches::head_branch(git, dir)? else {
        return Err(GitError::new(
            GitErrorKind::NoUpstream,
            "HEAD is detached: there is no branch to pull",
        ));
    };
    let Some(head) = commit::verify(git, dir, "HEAD")? else {
        return Err(GitError::new(
            GitErrorKind::NoUpstream,
            format!("{branch} has no commit yet"),
        ));
    };
    if remote::config_value(git, dir, &format!("branch.{branch}.merge"))?.is_none() {
        return Err(GitError::new(
            GitErrorKind::NoUpstream,
            format!("{branch} has no upstream"),
        ));
    }
    operation::require_idle(git, dir)?;
    run_pull(git, dir, mode, &head, &[])
}

/// Pulls `remote`'s branch `name` into the local branch `into`. Into the
/// branch checked out, it is a pull like `pull_current`'s. Into another
/// branch, only a fast-forward is possible without checking it out: the
/// remote branch is fetched straight into it, and the outcome's `head` is
/// that branch's new tip, not HEAD.
pub fn pull_branch(
    git: &Git,
    dir: &Path,
    remote: &str,
    name: &str,
    into: &str,
    mode: PullMode,
) -> Result<Outcome, GitError> {
    integration::require_remote(git, dir, remote)?;
    integration::require_branch_name(git, dir, name)?;
    let into_ref = integration::local_branch_ref(git, dir, into)?;
    let source = format!("{LOCAL_BRANCH_PREFIX}{name}");
    if branches::head_branch(git, dir)?.as_deref() == Some(into) {
        operation::require_idle(git, dir)?;
        let head = integration::head_sha(git, dir)?;
        return run_pull(git, dir, mode, &head, &[remote, &source]);
    }
    if mode != PullMode::FastForward {
        return Err(GitError::new(
            GitErrorKind::Failed,
            format!("{into} is not checked out: only a fast-forward can update it"),
        ));
    }
    fast_forward_elsewhere(git, dir, remote, &source, &into_ref)
}

/// `git pull` with the mode's flags, then `remote` and `source` when given.
/// HEAD unchanged after it is `UpToDate`.
fn run_pull(
    git: &Git,
    dir: &Path,
    mode: PullMode,
    before: &str,
    from: &[&str],
) -> Result<Outcome, GitError> {
    let mut args = vec!["pull"];
    args.extend(mode.flags());
    if !from.is_empty() {
        args.push("--end-of-options");
        args.extend(from);
    }
    let output = git.output_with_env(dir, args, Reach::Network, NO_EDITOR)?;
    match integration::finish(git, dir, &output, "pull")? {
        Outcome::Done { head } if head == before => Ok(Outcome::UpToDate),
        outcome => Ok(outcome),
    }
}

/// Fetches `source` straight into the branch `into_ref`, with no `+`: git
/// refuses a non-fast-forward, and a branch checked out in another
/// worktree. A refusal because `into_ref` already holds the commits
/// fetched is `UpToDate`: FETCH_HEAD, written even when git refuses the
/// update, says what was fetched.
fn fast_forward_elsewhere(
    git: &Git,
    dir: &Path,
    remote: &str,
    source: &str,
    into_ref: &str,
) -> Result<Outcome, GitError> {
    let tip = |git: &Git| {
        commit::verify(git, dir, into_ref)?.ok_or_else(|| {
            GitError::new(
                GitErrorKind::NotFound,
                format!("{into_ref} names no commit"),
            )
        })
    };
    let before = tip(git)?;
    let refspec = format!("{source}:{into_ref}");
    let output = git.output(
        dir,
        ["fetch", "--end-of-options", remote, refspec.as_str()],
        Reach::Network,
    )?;
    if !output.success {
        let error = integration::refusal(&output, "fetch");
        if error.kind == GitErrorKind::NotFastForward
            && let Some(fetched) = commit::verify(git, dir, "FETCH_HEAD^{commit}")?
            && integration::is_ancestor(git, dir, &fetched, into_ref)?
        {
            return Ok(Outcome::UpToDate);
        }
        return Err(error);
    }
    let after = tip(git)?;
    if after == before {
        return Ok(Outcome::UpToDate);
    }
    Ok(Outcome::Done { head: after })
}

#[cfg(test)]
mod tests {
    use std::fs;
    use std::path::PathBuf;

    use super::super::testing::{
        clone_of, commit_file, configure, git_in, git_stops, origin_with_clone, rev_parse,
    };
    use super::*;
    use crate::git::operation::State;

    fn git() -> Git {
        Git::locate().unwrap()
    }

    /// An origin, the clone the app works in (configured), and a second
    /// clone, someone else's.
    fn setup(dir: &Path) -> (PathBuf, PathBuf) {
        let (origin, clone) = origin_with_clone(dir);
        configure(&clone);
        let other = clone_of(&origin, dir, "other");
        (clone, other)
    }

    /// Someone else commits `content` in `file` and pushes `main`.
    fn push_from(other: &Path, file: &str, content: &str) -> String {
        commit_file(other, file, content, &format!("{file} from someone else"));
        git_in(other, &["push", "-q", "origin", "main"]);
        rev_parse(other, "HEAD")
    }

    fn parents(dir: &Path) -> usize {
        git_in(dir, &["log", "-1", "--format=%P"])
            .split_whitespace()
            .count()
    }

    #[test]
    fn deserializes_the_modes_in_kebab_case() {
        let modes: Vec<PullMode> =
            serde_json::from_value(serde_json::json!(["merge", "rebase", "fast-forward"])).unwrap();

        assert_eq!(
            modes,
            [PullMode::Merge, PullMode::Rebase, PullMode::FastForward]
        );
    }

    #[test]
    fn reads_a_branch_in_step_with_its_upstream_as_up_to_date() {
        let dir = tempfile::tempdir().unwrap();
        let (clone, _) = setup(dir.path());

        for mode in [PullMode::Merge, PullMode::Rebase, PullMode::FastForward] {
            assert_eq!(
                pull_current(&git(), &clone, mode).unwrap(),
                Outcome::UpToDate
            );
        }
    }

    #[test]
    fn fast_forwards_the_branch_checked_out() {
        let dir = tempfile::tempdir().unwrap();
        let (clone, other) = setup(dir.path());
        let pushed = push_from(&other, "a.txt", "a\n");

        let outcome = pull_current(&git(), &clone, PullMode::FastForward).unwrap();

        assert_eq!(outcome, Outcome::Done { head: pushed });
    }

    #[test]
    fn merges_a_diverged_upstream() {
        let dir = tempfile::tempdir().unwrap();
        let (clone, other) = setup(dir.path());
        push_from(&other, "a.txt", "a\n");
        commit_file(&clone, "b.txt", "b\n", "mine");

        let outcome = pull_current(&git(), &clone, PullMode::Merge).unwrap();

        assert_eq!(
            outcome,
            Outcome::Done {
                head: rev_parse(&clone, "HEAD")
            }
        );
        assert_eq!(parents(&clone), 2);
    }

    #[test]
    fn rebases_on_a_diverged_upstream() {
        let dir = tempfile::tempdir().unwrap();
        let (clone, other) = setup(dir.path());
        let pushed = push_from(&other, "a.txt", "a\n");
        commit_file(&clone, "b.txt", "b\n", "mine");

        let outcome = pull_current(&git(), &clone, PullMode::Rebase).unwrap();

        assert!(matches!(outcome, Outcome::Done { .. }));
        assert_eq!(parents(&clone), 1);
        assert_eq!(rev_parse(&clone, "HEAD~1"), pushed);
    }

    #[test]
    fn refuses_a_fast_forward_only_pull_of_a_diverged_upstream() {
        let dir = tempfile::tempdir().unwrap();
        let (clone, other) = setup(dir.path());
        push_from(&other, "a.txt", "a\n");
        commit_file(&clone, "b.txt", "b\n", "mine");
        let before = rev_parse(&clone, "HEAD");

        let error = pull_current(&git(), &clone, PullMode::FastForward).unwrap_err();

        assert_eq!(error.kind, GitErrorKind::NotFastForward);
        assert_eq!(rev_parse(&clone, "HEAD"), before);
    }

    #[test]
    fn stops_a_rebase_on_conflicts_then_continues_it() {
        let dir = tempfile::tempdir().unwrap();
        let (clone, other) = setup(dir.path());
        let pushed = push_from(&other, "README.md", "theirs\n");
        commit_file(&clone, "README.md", "ours\n", "mine");

        let outcome = pull_current(&git(), &clone, PullMode::Rebase).unwrap();
        let stopped = operation::state(&git(), &clone).unwrap();
        fs::write(clone.join("README.md"), "both\n").unwrap();
        operation::mark_resolved(&git(), &clone, "README.md").unwrap();
        let continued = operation::continue_operation(&git(), &clone).unwrap();

        let Outcome::Conflicted { conflicts } = outcome else {
            panic!("the rebase did not stop on conflicts");
        };
        assert_eq!(conflicts[0].path, "README.md");
        assert_eq!(stopped, State::Rebase);
        assert_eq!(
            continued,
            Outcome::Done {
                head: rev_parse(&clone, "HEAD")
            }
        );
        assert_eq!(rev_parse(&clone, "HEAD~1"), pushed);
        assert_eq!(operation::state(&git(), &clone).unwrap(), State::Idle);
    }

    #[test]
    fn stops_a_merge_on_conflicts() {
        let dir = tempfile::tempdir().unwrap();
        let (clone, other) = setup(dir.path());
        push_from(&other, "README.md", "theirs\n");
        commit_file(&clone, "README.md", "ours\n", "mine");

        let outcome = pull_current(&git(), &clone, PullMode::Merge).unwrap();

        assert!(matches!(outcome, Outcome::Conflicted { .. }));
        assert_eq!(operation::state(&git(), &clone).unwrap(), State::Merge);
    }

    #[test]
    fn refuses_to_rebase_over_local_changes() {
        let dir = tempfile::tempdir().unwrap();
        let (clone, other) = setup(dir.path());
        push_from(&other, "a.txt", "a\n");
        commit_file(&clone, "b.txt", "b\n", "mine");
        fs::write(clone.join("README.md"), "dirty\n").unwrap();

        let error = pull_current(&git(), &clone, PullMode::Rebase).unwrap_err();

        assert_eq!(error.kind, GitErrorKind::WouldOverwrite);
    }

    #[test]
    fn refuses_to_pull_with_no_upstream_or_no_branch() {
        let dir = tempfile::tempdir().unwrap();
        let (clone, _) = setup(dir.path());
        git_in(&clone, &["switch", "-q", "-c", "local-only"]);
        let untracked = pull_current(&git(), &clone, PullMode::Merge).unwrap_err();
        git_in(&clone, &["switch", "-q", "--detach", "main"]);
        let detached = pull_current(&git(), &clone, PullMode::Merge).unwrap_err();

        assert_eq!(untracked.kind, GitErrorKind::NoUpstream);
        assert_eq!(detached.kind, GitErrorKind::NoUpstream);
    }

    #[test]
    fn refuses_to_pull_while_an_operation_is_in_progress() {
        let dir = tempfile::tempdir().unwrap();
        let (clone, other) = setup(dir.path());
        push_from(&other, "README.md", "theirs\n");
        commit_file(&clone, "README.md", "ours\n", "mine");
        git_stops(&clone, &["pull", "--no-rebase", "--no-edit"]);

        let error = pull_current(&git(), &clone, PullMode::Merge).unwrap_err();

        assert_eq!(error.kind, GitErrorKind::OperationInProgress);
    }

    #[test]
    fn fast_forwards_a_branch_that_is_not_checked_out() {
        let dir = tempfile::tempdir().unwrap();
        let (clone, other) = setup(dir.path());
        git_in(&clone, &["branch", "side"]);
        git_in(&clone, &["switch", "-q", "-c", "elsewhere"]);
        let pushed = push_from(&other, "a.txt", "a\n");
        let head = rev_parse(&clone, "HEAD");

        let outcome = pull_branch(
            &git(),
            &clone,
            "origin",
            "main",
            "side",
            PullMode::FastForward,
        )
        .unwrap();
        let again = pull_branch(
            &git(),
            &clone,
            "origin",
            "main",
            "side",
            PullMode::FastForward,
        )
        .unwrap();

        assert_eq!(
            outcome,
            Outcome::Done {
                head: pushed.clone()
            }
        );
        assert_eq!(again, Outcome::UpToDate);
        assert_eq!(rev_parse(&clone, "side"), pushed);
        assert_eq!(rev_parse(&clone, "HEAD"), head);
    }

    #[test]
    fn reads_a_branch_ahead_of_the_remote_as_up_to_date() {
        let dir = tempfile::tempdir().unwrap();
        let (clone, _) = setup(dir.path());
        git_in(&clone, &["switch", "-q", "-c", "side"]);
        commit_file(&clone, "b.txt", "b\n", "mine");
        git_in(&clone, &["switch", "-q", "main"]);

        let outcome = pull_branch(
            &git(),
            &clone,
            "origin",
            "main",
            "side",
            PullMode::FastForward,
        )
        .unwrap();

        assert_eq!(outcome, Outcome::UpToDate);
    }

    #[test]
    fn refuses_to_update_a_diverged_branch_that_is_not_checked_out() {
        let dir = tempfile::tempdir().unwrap();
        let (clone, other) = setup(dir.path());
        git_in(&clone, &["switch", "-q", "-c", "side"]);
        commit_file(&clone, "b.txt", "b\n", "mine");
        git_in(&clone, &["switch", "-q", "main"]);
        push_from(&other, "a.txt", "a\n");
        let before = rev_parse(&clone, "side");

        let error = pull_branch(
            &git(),
            &clone,
            "origin",
            "main",
            "side",
            PullMode::FastForward,
        )
        .unwrap_err();
        let merge =
            pull_branch(&git(), &clone, "origin", "main", "side", PullMode::Merge).unwrap_err();

        assert_eq!(error.kind, GitErrorKind::NotFastForward);
        assert_eq!(merge.kind, GitErrorKind::Failed);
        assert_eq!(rev_parse(&clone, "side"), before);
    }

    #[test]
    fn refuses_to_update_a_branch_checked_out_in_another_worktree() {
        let dir = tempfile::tempdir().unwrap();
        let (clone, other) = setup(dir.path());
        let linked = dir.path().join("linked");
        git_in(
            &clone,
            &[
                "worktree",
                "add",
                "-q",
                "-b",
                "side",
                linked.to_str().unwrap(),
            ],
        );
        push_from(&other, "a.txt", "a\n");

        let error = pull_branch(
            &git(),
            &clone,
            "origin",
            "main",
            "side",
            PullMode::FastForward,
        )
        .unwrap_err();

        assert_eq!(error.kind, GitErrorKind::CurrentBranch);
    }

    #[test]
    fn pulls_into_the_branch_checked_out() {
        let dir = tempfile::tempdir().unwrap();
        let (clone, other) = setup(dir.path());
        git_in(&other, &["switch", "-q", "-c", "feat/x"]);
        commit_file(&other, "x.txt", "x\n", "x");
        git_in(&other, &["push", "-q", "origin", "feat/x"]);
        commit_file(&clone, "b.txt", "b\n", "mine");

        let outcome =
            pull_branch(&git(), &clone, "origin", "feat/x", "main", PullMode::Merge).unwrap();

        assert!(matches!(outcome, Outcome::Done { .. }));
        assert_eq!(parents(&clone), 2);
        assert_eq!(rev_parse(&clone, "HEAD^2"), rev_parse(&other, "feat/x"));
    }

    #[test]
    fn refuses_names_that_are_not_branches_or_remotes() {
        let dir = tempfile::tempdir().unwrap();
        let (clone, _) = setup(dir.path());
        git_in(&clone, &["branch", "side"]);

        let plus = pull_branch(
            &git(),
            &clone,
            "origin",
            "+main",
            "side",
            PullMode::FastForward,
        )
        .unwrap_err();
        let remote = pull_branch(
            &git(),
            &clone,
            "nowhere",
            "main",
            "side",
            PullMode::FastForward,
        )
        .unwrap_err();
        let into = pull_branch(
            &git(),
            &clone,
            "origin",
            "main",
            "nope",
            PullMode::FastForward,
        )
        .unwrap_err();
        let missing = pull_branch(
            &git(),
            &clone,
            "origin",
            "nope",
            "side",
            PullMode::FastForward,
        )
        .unwrap_err();

        assert_eq!(plus.kind, GitErrorKind::InvalidBranchName);
        assert_eq!(remote.kind, GitErrorKind::NotFound);
        assert_eq!(into.kind, GitErrorKind::NotFound);
        assert_eq!(missing.kind, GitErrorKind::NotFound);
    }
}

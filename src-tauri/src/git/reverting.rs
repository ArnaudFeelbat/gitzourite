//! Reverting a commit on HEAD: a new commit that undoes its changes.

use std::path::Path;

use super::commit;
use super::error::{GitError, GitErrorKind};
use super::integration::{self, NO_EDITOR, Outcome};
use super::operation;
use super::runner::{Git, GitOutput, Reach};

/// The parent a merge commit is reverted against: its first, the branch it
/// was merged into, so the revert takes out what the merge brought in.
const MAINLINE: &str = "1";

// Matched, lowercased, against git's stdout under `LC_ALL=C`: what `git
// commit` says when the revert would change nothing, with a clean work
// tree, or with changes git leaves out of the commit.
const NOTHING_TO_COMMIT: &[&str] = &["nothing to commit", "no changes added to commit"];

/// Reverts the commit `text` (a full id or a unique prefix) on HEAD with
/// the message git writes. A merge commit is reverted against its first
/// parent (`-m 1`). When HEAD no longer holds any of its changes there is
/// nothing to commit; stopped on conflicts, the revert is in progress until
/// it is continued or aborted.
pub fn revert(git: &Git, dir: &Path, text: &str) -> Result<Outcome, GitError> {
    let sha = commit::resolve(git, dir, text)?;
    let merge = commit::parents(git, dir, &sha)?.len() > 1;
    integration::head_sha(git, dir)?;
    operation::require_idle(git, dir)?;
    let mut args = vec!["revert", "--no-edit"];
    if merge {
        args.extend(["-m", MAINLINE]);
    }
    args.extend(["--end-of-options", sha.as_str()]);
    let output = git.output_with_env(dir, args, Reach::Local, NO_EDITOR)?;
    if !output.success
        && says_nothing_to_commit(&output)
        && integration::conflicts(git, dir)?.is_empty()
    {
        return Err(GitError::new(
            GitErrorKind::NothingToCommit,
            "HEAD holds none of the commit's changes any more",
        )
        .with_details(output.stdout));
    }
    integration::finish(git, dir, &output, "revert")
}

fn says_nothing_to_commit(output: &GitOutput) -> bool {
    let lowered = output.stdout.to_lowercase();
    NOTHING_TO_COMMIT
        .iter()
        .any(|phrase| lowered.contains(phrase))
}

#[cfg(test)]
mod tests {
    use std::fs;

    use super::super::testing::{commit_file, git_in, git_stops, repository, rev_parse};
    use super::*;
    use crate::git::operation::{Operation, State};

    fn git() -> Git {
        Git::locate().unwrap()
    }

    fn subject(repo: &Path) -> String {
        git_in(repo, &["log", "-1", "--format=%s"])
            .trim()
            .to_owned()
    }

    fn message(repo: &Path) -> String {
        git_in(repo, &["log", "-1", "--format=%B"])
    }

    #[test]
    fn reverts_a_commit_in_a_new_commit() {
        let dir = tempfile::tempdir().unwrap();
        let repo = repository(dir.path());
        commit_file(&repo, "added.txt", "added\n", "add a file");
        let added = rev_parse(&repo, "HEAD");
        commit_file(&repo, "later.txt", "later\n", "later");
        let before = rev_parse(&repo, "HEAD");

        let outcome = revert(&git(), &repo, &added[..7]).unwrap();

        assert_eq!(
            outcome,
            Outcome::Done {
                head: rev_parse(&repo, "HEAD")
            }
        );
        assert_eq!(rev_parse(&repo, "HEAD~1"), before);
        assert_eq!(subject(&repo), "Revert \"add a file\"");
        assert!(message(&repo).contains(&format!("This reverts commit {added}.")));
        assert!(!repo.join("added.txt").exists());
        assert!(repo.join("later.txt").exists());
    }

    #[test]
    fn reverts_a_merge_commit_against_its_first_parent() {
        let dir = tempfile::tempdir().unwrap();
        let repo = repository(dir.path());
        git_in(&repo, &["switch", "-q", "-c", "feature"]);
        commit_file(&repo, "feature.txt", "feature\n", "feature");
        git_in(&repo, &["switch", "-q", "main"]);
        commit_file(&repo, "main.txt", "main\n", "main");
        let mainline = rev_parse(&repo, "HEAD");
        git_in(&repo, &["merge", "-q", "--no-ff", "--no-edit", "feature"]);
        let merge = rev_parse(&repo, "HEAD");

        let outcome = revert(&git(), &repo, &merge).unwrap();

        assert!(matches!(outcome, Outcome::Done { .. }));
        assert!(message(&repo).contains(&format!(
            "This reverts commit {merge}, reversing\nchanges made to {mainline}."
        )));
        assert!(!repo.join("feature.txt").exists());
        assert!(repo.join("main.txt").exists());
    }

    #[test]
    fn stops_on_conflicts_then_continues_or_aborts() {
        let dir = tempfile::tempdir().unwrap();
        let repo = repository(dir.path());
        commit_file(&repo, "shared.txt", "first\n", "first");
        let first = rev_parse(&repo, "HEAD");
        commit_file(&repo, "shared.txt", "second\n", "second");
        let before = rev_parse(&repo, "HEAD");

        let stopped = revert(&git(), &repo, &first).unwrap();
        let status = operation::status(&git(), &repo).unwrap();
        operation::abort_operation(&git(), &repo).unwrap();
        let aborted = rev_parse(&repo, "HEAD");
        revert(&git(), &repo, &first).unwrap();
        fs::write(repo.join("shared.txt"), "resolved\n").unwrap();
        operation::mark_resolved(&git(), &repo, "shared.txt").unwrap();
        let continued = operation::continue_operation(&git(), &repo).unwrap();

        let Outcome::Conflicted { conflicts } = stopped else {
            panic!("the revert did not stop on its conflict");
        };
        assert_eq!(conflicts[0].path, "shared.txt");
        assert_eq!(status.operation, Operation::Revert);
        assert_eq!(aborted, before);
        assert_eq!(
            continued,
            Outcome::Done {
                head: rev_parse(&repo, "HEAD")
            }
        );
        assert_eq!(subject(&repo), "Revert \"first\"");
        assert_eq!(rev_parse(&repo, "HEAD~1"), before);
        assert_eq!(operation::state(&git(), &repo).unwrap(), State::Idle);
    }

    #[test]
    fn reads_a_revert_that_changes_nothing_as_nothing_to_commit() {
        let dir = tempfile::tempdir().unwrap();
        let repo = repository(dir.path());
        commit_file(&repo, "shared.txt", "changed\n", "change");
        let change = rev_parse(&repo, "HEAD");
        commit_file(&repo, "shared.txt", "base\n", "undo by hand");
        let before = rev_parse(&repo, "HEAD");

        let clean = revert(&git(), &repo, &change).unwrap_err();
        fs::write(repo.join("other.txt"), "untracked\n").unwrap();
        git_in(&repo, &["add", "--", "other.txt"]);
        git_in(&repo, &["commit", "-q", "-m", "other"]);
        fs::write(repo.join("other.txt"), "unstaged\n").unwrap();
        let unrelated_changes = revert(&git(), &repo, &change).unwrap_err();

        assert_eq!(clean.kind, GitErrorKind::NothingToCommit);
        assert_eq!(unrelated_changes.kind, GitErrorKind::NothingToCommit);
        assert_eq!(rev_parse(&repo, "HEAD~1"), before);
        assert_eq!(operation::state(&git(), &repo).unwrap(), State::Idle);
    }

    #[test]
    fn refuses_unknown_commits_local_changes_and_busy_trees() {
        let dir = tempfile::tempdir().unwrap();
        let repo = repository(dir.path());
        commit_file(&repo, "shared.txt", "changed\n", "change");
        let change = rev_parse(&repo, "HEAD");

        let unknown = revert(&git(), &repo, "HEAD").unwrap_err();
        fs::write(repo.join("shared.txt"), "dirty\n").unwrap();
        let dirty = revert(&git(), &repo, &change).unwrap_err();
        git_in(&repo, &["checkout", "--", "shared.txt"]);
        git_in(&repo, &["switch", "-q", "-c", "conflicting"]);
        commit_file(&repo, "shared.txt", "a\n", "a");
        git_in(&repo, &["switch", "-q", "main"]);
        commit_file(&repo, "shared.txt", "b\n", "b");
        git_stops(&repo, &["merge", "conflicting"]);
        let busy = revert(&git(), &repo, &change).unwrap_err();

        assert_eq!(unknown.kind, GitErrorKind::NotFound);
        assert_eq!(dirty.kind, GitErrorKind::WouldOverwrite);
        assert_eq!(busy.kind, GitErrorKind::OperationInProgress);
    }
}

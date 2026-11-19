//! Moves the branch checked out to another commit: `git reset`.

use std::path::Path;

use serde::Deserialize;

use super::branches;
use super::commit;
use super::error::{GitError, GitErrorKind, classify_stderr};
use super::operation;
use super::runner::{Git, Reach};

/// What `git reset` does besides moving the branch.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum ResetMode {
    /// The index and the work tree are left as they are: what the commits
    /// left behind brought in stays staged.
    Soft,
    /// The index is reset, the work tree left: their changes stay, unstaged.
    Mixed,
    /// The index and the work tree are reset: uncommitted changes to tracked
    /// files are lost. Untracked files stay.
    Hard,
}

impl ResetMode {
    fn flag(self) -> &'static str {
        match self {
            Self::Soft => "--soft",
            Self::Mixed => "--mixed",
            Self::Hard => "--hard",
        }
    }
}

/// Moves `branch`, which must be the branch checked out, to the commit `sha`
/// (a full id or a unique prefix), and answers that commit's full id.
///
/// The UI names the branch it showed: if HEAD has since moved to another
/// branch or been detached, nothing is reset (`head-moved`), so the branch
/// reset is always the one the person read. Nothing is reset either while a
/// merge, a cherry-pick, a rebase or a revert is stopped in progress, nor
/// with files left unmerged: those have their own continue and abort.
pub fn reset(
    git: &Git,
    dir: &Path,
    branch: &str,
    sha: &str,
    mode: ResetMode,
) -> Result<String, GitError> {
    if branches::head_branch(git, dir)?.as_deref() != Some(branch) {
        return Err(GitError::new(
            GitErrorKind::HeadMoved,
            format!("HEAD is no longer on {branch}"),
        ));
    }
    operation::require_idle(git, dir)?;
    // Only a full id resolved from hex reaches git: it can be read neither
    // as an option nor as a path.
    let full = commit::resolve(git, dir, sha)?;
    let output = git.output(
        dir,
        ["reset", "-q", mode.flag(), full.as_str()],
        Reach::Local,
    )?;
    if !output.success {
        return Err(GitError::new(
            classify_stderr(&output.stderr),
            format!("git reset {} {full} failed", mode.flag()),
        )
        .with_details(output.stderr));
    }
    Ok(full)
}

#[cfg(test)]
mod tests {
    use std::fs;
    use std::path::{Path, PathBuf};

    use super::super::testing::{commit_file, diverge, git_in, git_stops, repository, rev_parse};
    use super::*;

    fn git() -> Git {
        Git::locate().unwrap()
    }

    /// A repository on `main` with `base`, then `one` and `two` changing
    /// `f.txt`; answers it with `one`'s sha.
    fn three_commits(dir: &Path) -> (PathBuf, String) {
        let repo = repository(dir);
        commit_file(&repo, "f.txt", "one\n", "one");
        let one = rev_parse(&repo, "HEAD");
        commit_file(&repo, "f.txt", "two\n", "two");
        (repo, one)
    }

    /// `git status --porcelain`, one line per changed file.
    fn status(repo: &Path) -> String {
        git_in(repo, &["status", "--porcelain"])
    }

    #[test]
    fn reads_the_modes_as_the_front_end_sends_them() {
        let modes: Vec<ResetMode> =
            serde_json::from_value(serde_json::json!(["soft", "mixed", "hard"])).unwrap();

        assert_eq!(modes, [ResetMode::Soft, ResetMode::Mixed, ResetMode::Hard]);
    }

    #[test]
    fn a_soft_reset_keeps_the_later_changes_staged() {
        let dir = tempfile::tempdir().unwrap();
        let (repo, one) = three_commits(dir.path());

        let reset = reset(&git(), &repo, "main", &one[..7], ResetMode::Soft).unwrap();

        assert_eq!(reset, one);
        assert_eq!(rev_parse(&repo, "main"), one);
        assert_eq!(status(&repo), "M  f.txt\n");
        assert_eq!(fs::read_to_string(repo.join("f.txt")).unwrap(), "two\n");
    }

    #[test]
    fn a_mixed_reset_keeps_the_later_changes_unstaged() {
        let dir = tempfile::tempdir().unwrap();
        let (repo, one) = three_commits(dir.path());

        reset(&git(), &repo, "main", &one, ResetMode::Mixed).unwrap();

        assert_eq!(rev_parse(&repo, "main"), one);
        assert_eq!(status(&repo), " M f.txt\n");
        assert_eq!(fs::read_to_string(repo.join("f.txt")).unwrap(), "two\n");
    }

    #[test]
    fn a_hard_reset_discards_the_later_changes_and_local_edits_but_not_untracked_files() {
        let dir = tempfile::tempdir().unwrap();
        let (repo, one) = three_commits(dir.path());
        fs::write(repo.join("shared.txt"), "edited\n").unwrap();
        fs::write(repo.join("new.txt"), "untracked\n").unwrap();

        reset(&git(), &repo, "main", &one, ResetMode::Hard).unwrap();

        assert_eq!(rev_parse(&repo, "main"), one);
        assert_eq!(status(&repo), "?? new.txt\n");
        assert_eq!(fs::read_to_string(repo.join("f.txt")).unwrap(), "one\n");
        assert_eq!(
            fs::read_to_string(repo.join("shared.txt")).unwrap(),
            "base\n"
        );
    }

    #[test]
    fn refuses_when_head_is_no_longer_on_the_branch() {
        let dir = tempfile::tempdir().unwrap();
        let (repo, one) = three_commits(dir.path());
        let before = rev_parse(&repo, "HEAD");
        git_in(&repo, &["branch", "other"]);

        let elsewhere = reset(&git(), &repo, "other", &one, ResetMode::Hard).unwrap_err();
        git_in(&repo, &["switch", "-q", "--detach"]);
        let detached = reset(&git(), &repo, "main", &one, ResetMode::Hard).unwrap_err();

        assert_eq!(elsewhere.kind, GitErrorKind::HeadMoved);
        assert_eq!(detached.kind, GitErrorKind::HeadMoved);
        assert_eq!(rev_parse(&repo, "main"), before);
        assert_eq!(rev_parse(&repo, "other"), before);
    }

    #[test]
    fn refuses_what_is_no_commit_id() {
        let dir = tempfile::tempdir().unwrap();
        let (repo, _) = three_commits(dir.path());
        let before = rev_parse(&repo, "HEAD");

        for text in ["main", "--hard", "HEAD~1", "0000000"] {
            let error = reset(&git(), &repo, "main", text, ResetMode::Hard).unwrap_err();
            assert_eq!(error.kind, GitErrorKind::NotFound, "{text:?}");
        }
        assert_eq!(rev_parse(&repo, "HEAD"), before);
    }

    #[test]
    fn refuses_while_a_merge_is_stopped_on_conflicts() {
        let dir = tempfile::tempdir().unwrap();
        let repo = repository(dir.path());
        let base = rev_parse(&repo, "HEAD");
        diverge(&repo, "shared.txt", "ours\n", "theirs\n");
        git_stops(&repo, &["merge", "feature"]);
        let before = rev_parse(&repo, "HEAD");

        let error = reset(&git(), &repo, "main", &base, ResetMode::Soft).unwrap_err();

        assert_eq!(error.kind, GitErrorKind::OperationInProgress);
        assert_eq!(rev_parse(&repo, "HEAD"), before);
    }
}

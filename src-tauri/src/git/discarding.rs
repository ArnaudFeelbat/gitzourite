//! Throws away every uncommitted change of the working copy, as GitKraken's
//! "Discard all changes" does.

use std::path::Path;

use super::commit;
use super::error::GitError;
use super::operation;
use super::runner::{Git, Reach};

/// Puts the index and the work tree back to HEAD and deletes the untracked
/// files and directories. Ignored files stay: they are not changes the
/// working copy lists, and often hold what a build or a `.env` needs.
///
/// Nothing is discarded while a merge, a cherry-pick, a rebase or a revert
/// is stopped in progress, nor with files left unmerged: a hard reset would
/// end the operation half-way, which its own abort does properly.
pub fn discard_all(git: &Git, dir: &Path) -> Result<(), GitError> {
    operation::require_idle(git, dir)?;
    if commit::verify(git, dir, "HEAD")?.is_some() {
        git.run(dir, ["reset", "--hard", "-q", "HEAD"], Reach::Local)?;
    } else {
        // On a branch with no commit yet there is no HEAD to reset to: the
        // index is emptied, and its files, untracked now, are cleaned below.
        git.run(dir, ["read-tree", "--empty"], Reach::Local)?;
    }
    // `-f` whatever `clean.requireForce` says, `-d` for whole new
    // directories; no `-x`, so ignored files are kept.
    git.run(dir, ["clean", "-f", "-d", "-q"], Reach::Local)?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use std::fs;

    use super::super::error::GitErrorKind;
    use super::super::status;
    use super::super::testing::{commit_file, diverge, git_in, git_stops, repository};
    use super::*;

    fn git() -> Git {
        Git::locate().unwrap()
    }

    #[test]
    fn discards_staged_unstaged_and_untracked_changes_but_not_ignored_files() {
        let dir = tempfile::tempdir().unwrap();
        git_in(dir.path(), &["init", "-q"]);
        commit_file(dir.path(), ".gitignore", "build/\n", "ignore");
        commit_file(dir.path(), "a.txt", "one\n", "a");
        commit_file(dir.path(), "b.txt", "bee\n", "b");
        fs::write(dir.path().join("a.txt"), "changed\n").unwrap();
        fs::write(dir.path().join("b.txt"), "staged\n").unwrap();
        git_in(dir.path(), &["add", "b.txt"]);
        fs::create_dir(dir.path().join("new")).unwrap();
        fs::write(dir.path().join("new/file.txt"), "new\n").unwrap();
        fs::create_dir(dir.path().join("build")).unwrap();
        fs::write(dir.path().join("build/out.bin"), "kept\n").unwrap();

        discard_all(&git(), dir.path()).unwrap();

        let after = status::read(&git(), dir.path()).unwrap();
        assert!(after.staged.is_empty());
        assert!(after.unstaged.is_empty());
        assert_eq!(
            fs::read_to_string(dir.path().join("a.txt")).unwrap(),
            "one\n"
        );
        assert_eq!(
            fs::read_to_string(dir.path().join("b.txt")).unwrap(),
            "bee\n"
        );
        assert!(!dir.path().join("new").exists());
        assert!(dir.path().join("build/out.bin").exists());
    }

    #[test]
    fn discards_in_a_repository_with_no_commit() {
        let dir = tempfile::tempdir().unwrap();
        git_in(dir.path(), &["init", "-q"]);
        fs::write(dir.path().join("staged.txt"), "x").unwrap();
        git_in(dir.path(), &["add", "staged.txt"]);
        fs::write(dir.path().join("loose.txt"), "y").unwrap();

        discard_all(&git(), dir.path()).unwrap();

        let after = status::read(&git(), dir.path()).unwrap();
        assert!(after.staged.is_empty());
        assert!(after.unstaged.is_empty());
        assert!(!dir.path().join("staged.txt").exists());
    }

    #[test]
    fn refuses_while_a_merge_is_stopped_on_conflicts() {
        let dir = tempfile::tempdir().unwrap();
        let repo = repository(dir.path());
        diverge(&repo, "a.txt", "ours\n", "theirs\n");
        git_stops(&repo, &["merge", "-q", "feature"]);

        let refused = discard_all(&git(), &repo).unwrap_err();

        assert_eq!(refused.kind, GitErrorKind::OperationInProgress);
        assert!(repo.join(".git/MERGE_HEAD").exists());
    }
}

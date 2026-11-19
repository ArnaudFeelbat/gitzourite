//! Renames a local branch: `git branch -m`.

use std::path::Path;

use super::branches::{self, ALREADY_EXISTS};
use super::error::{GitError, GitErrorKind, classify_stderr};
use super::runner::{Git, Reach};

/// Renames the local branch `name` to `new_name`. The branch checked out may
/// be renamed: HEAD follows it. Git moves the branch's configuration with
/// it, so its upstream is kept as it was; nothing on a remote changes.
/// Renaming a branch to its own name changes nothing.
pub fn rename(git: &Git, dir: &Path, name: &str, new_name: &str) -> Result<(), GitError> {
    branches::validate_name(git, dir, name)?;
    branches::validate_name(git, dir, new_name)?;
    branches::require_local_branch(git, dir, name)?;
    if name == new_name {
        return Ok(());
    }
    if branches::local_branch_exists(git, dir, new_name)? {
        return Err(GitError::new(
            GitErrorKind::BranchExists,
            format!("a branch named {new_name} already exists"),
        ));
    }
    // Both names are validated and cannot start with a dash; `--` still
    // keeps git from ever reading them as options.
    let output = git.output(dir, ["branch", "-m", "--", name, new_name], Reach::Local)?;
    if output.success {
        return Ok(());
    }
    let kind = if output.stderr.contains(ALREADY_EXISTS) {
        GitErrorKind::BranchExists
    } else {
        classify_stderr(&output.stderr)
    };
    Err(
        GitError::new(kind, format!("git branch -m {name} {new_name} failed"))
            .with_details(output.stderr),
    )
}

#[cfg(test)]
mod tests {
    use super::super::testing::{git_in, origin_with_clone};
    use super::*;

    fn git() -> Git {
        Git::locate().unwrap()
    }

    fn branches_of(dir: &Path) -> String {
        git_in(dir, &["branch", "--format=%(refname:short)"])
    }

    #[test]
    fn renames_a_branch_keeping_its_upstream() {
        let dir = tempfile::tempdir().unwrap();
        let (_, clone) = origin_with_clone(dir.path());
        git_in(
            &clone,
            &["branch", "-q", "--track", "feat/x", "origin/main"],
        );

        rename(&git(), &clone, "feat/x", "feat/y").unwrap();

        assert_eq!(branches_of(&clone), "feat/y\nmain\n");
        assert_eq!(
            git_in(&clone, &["rev-parse", "--abbrev-ref", "feat/y@{upstream}"]).trim(),
            "origin/main"
        );
    }

    #[test]
    fn renames_the_branch_checked_out_and_head_follows() {
        let dir = tempfile::tempdir().unwrap();
        let (_, clone) = origin_with_clone(dir.path());

        rename(&git(), &clone, "main", "trunk").unwrap();

        assert_eq!(
            git_in(&clone, &["symbolic-ref", "--short", "HEAD"]).trim(),
            "trunk"
        );
    }

    #[test]
    fn refuses_a_taken_or_invalid_name_and_a_missing_branch() {
        let dir = tempfile::tempdir().unwrap();
        let (_, clone) = origin_with_clone(dir.path());
        git_in(&clone, &["branch", "-q", "feat/x"]);

        let taken = rename(&git(), &clone, "feat/x", "main").unwrap_err();
        let invalid = rename(&git(), &clone, "feat/x", "a..b").unwrap_err();
        let dash = rename(&git(), &clone, "feat/x", "-f").unwrap_err();
        let missing = rename(&git(), &clone, "nope", "other").unwrap_err();

        assert_eq!(taken.kind, GitErrorKind::BranchExists);
        assert_eq!(invalid.kind, GitErrorKind::InvalidBranchName);
        assert_eq!(dash.kind, GitErrorKind::InvalidBranchName);
        assert_eq!(missing.kind, GitErrorKind::NotFound);
        assert_eq!(branches_of(&clone), "feat/x\nmain\n");
    }

    #[test]
    fn changes_nothing_when_renamed_to_its_own_name() {
        let dir = tempfile::tempdir().unwrap();
        let (_, clone) = origin_with_clone(dir.path());

        rename(&git(), &clone, "main", "main").unwrap();

        assert_eq!(branches_of(&clone), "main\n");
    }
}

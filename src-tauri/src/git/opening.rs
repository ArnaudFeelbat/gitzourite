//! Which file of a work tree the system may open in its default app: one
//! the UI names by its path in the work tree, and nothing outside it.

use std::io;
use std::path::{Component, Path, PathBuf};

use super::error::{GitError, GitErrorKind};
use super::runner::{Git, Reach};

/// The absolute path of `file`, a path relative to the top of the work
/// tree that holds `dir`, checked to stay inside that work tree once every
/// symlink is followed.
pub fn work_tree_file(git: &Git, dir: &Path, file: &str) -> Result<PathBuf, GitError> {
    let stdout = git.run(dir, ["rev-parse", "--show-toplevel"], Reach::Local)?;
    let top = stdout.strip_suffix('\n').unwrap_or(&stdout);
    inside(Path::new(top), file)
}

/// `file` under `work_tree`, refused when it is absolute, climbs with
/// `..`, or resolves outside the work tree through a symlink.
fn inside(work_tree: &Path, file: &str) -> Result<PathBuf, GitError> {
    let relative = Path::new(file);
    let plain = relative
        .components()
        .all(|component| matches!(component, Component::Normal(_) | Component::CurDir));
    if file.is_empty() || !plain {
        return Err(GitError::new(
            GitErrorKind::Failed,
            format!("{file:?} is not a path inside the work tree"),
        ));
    }
    let root = work_tree.canonicalize().map_err(|error| {
        GitError::new(
            GitErrorKind::Failed,
            format!("the work tree could not be read: {error}"),
        )
    })?;
    let target = root.join(relative).canonicalize().map_err(|error| {
        let kind = if error.kind() == io::ErrorKind::NotFound {
            GitErrorKind::NotFound
        } else {
            GitErrorKind::Failed
        };
        GitError::new(kind, format!("{file} could not be read: {error}"))
    })?;
    if !target.starts_with(&root) {
        return Err(GitError::new(
            GitErrorKind::Failed,
            format!("{file} leads outside the work tree"),
        ));
    }
    Ok(target)
}

#[cfg(test)]
mod tests {
    use std::fs;
    use std::os::unix::fs::symlink;

    use super::super::testing::repository;
    use super::*;

    #[test]
    fn finds_a_file_of_the_work_tree() {
        let dir = tempfile::tempdir().unwrap();
        let repo = repository(dir.path());
        fs::create_dir(repo.join("sub")).unwrap();
        fs::write(repo.join("sub/a b.txt"), "x").unwrap();

        let path =
            work_tree_file(&Git::locate().unwrap(), &repo.join("sub"), "sub/a b.txt").unwrap();

        assert_eq!(path, repo.canonicalize().unwrap().join("sub/a b.txt"));
    }

    #[test]
    fn refuses_absolute_paths_and_parent_components() {
        let dir = tempfile::tempdir().unwrap();
        let repo = repository(dir.path());

        for file in ["/etc/hosts", "../outside.txt", "sub/../../outside.txt", ""] {
            let error = inside(&repo, file).unwrap_err();

            assert_eq!(error.kind, GitErrorKind::Failed, "{file}");
        }
    }

    #[test]
    fn refuses_a_symlink_that_leads_outside() {
        let dir = tempfile::tempdir().unwrap();
        let repo = repository(dir.path());
        fs::write(dir.path().join("secret.txt"), "x").unwrap();
        symlink(dir.path().join("secret.txt"), repo.join("link.txt")).unwrap();
        symlink(dir.path(), repo.join("folder")).unwrap();

        let file = inside(&repo, "link.txt").unwrap_err();
        let folder = inside(&repo, "folder/secret.txt").unwrap_err();

        assert_eq!(file.kind, GitErrorKind::Failed);
        assert_eq!(folder.kind, GitErrorKind::Failed);
    }

    #[test]
    fn follows_a_symlink_that_stays_inside() {
        let dir = tempfile::tempdir().unwrap();
        let repo = repository(dir.path());
        symlink("shared.txt", repo.join("link.txt")).unwrap();

        let path = inside(&repo, "link.txt").unwrap();

        assert_eq!(path, repo.canonicalize().unwrap().join("shared.txt"));
    }

    #[test]
    fn reads_a_missing_file_as_not_found() {
        let dir = tempfile::tempdir().unwrap();
        let repo = repository(dir.path());

        let error = inside(&repo, "nope.txt").unwrap_err();

        assert_eq!(error.kind, GitErrorKind::NotFound);
    }
}

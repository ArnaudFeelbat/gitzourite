use std::ffi::OsStr;
use std::fs;
use std::path::{Path, PathBuf};

use serde::Serialize;

use super::error::{GitError, GitErrorKind};
use super::runner::{Git, Reach};

const BRANCH_REF_PREFIX: &str = "refs/heads/";

/// What HEAD points at.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(tag = "kind", rename_all = "kebab-case")]
pub enum Head {
    /// A branch with at least one commit.
    Branch { name: String },
    /// A commit, outside any branch.
    Detached { sha: String },
    /// A branch with no commit yet, as in a freshly initialised repository.
    Unborn { branch: String },
}

/// A work tree, as the front end opens it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Repository {
    /// The work tree's root, absolute.
    pub path: String,
    /// The root folder's name.
    pub name: String,
    pub head: Head,
}

/// The repository that holds `path`: its root, its name and its HEAD. A
/// subfolder opens the repository around it.
pub fn inspect(git: &Git, path: &Path) -> Result<Repository, GitError> {
    if !path.is_dir() {
        return Err(GitError::new(
            GitErrorKind::NotARepository,
            format!("{} is not a folder", path.display()),
        ));
    }
    let toplevel =
        parse_toplevel(&git.run(path, ["rev-parse", "--show-toplevel"], Reach::Local)?)?;
    let symbolic = git.output(&toplevel, ["symbolic-ref", "-q", "HEAD"], Reach::Local)?;
    let commit = git.output(
        &toplevel,
        ["rev-parse", "--verify", "-q", "HEAD"],
        Reach::Local,
    )?;
    let head = parse_head(
        symbolic.success.then_some(symbolic.stdout.as_str()),
        commit.success.then_some(commit.stdout.as_str()),
    )?;
    Ok(Repository {
        name: folder_name(&toplevel)?,
        path: path_text(&toplevel)?,
        head,
    })
}

/// Clones `url` into `destination`, then inspects the clone. An existing,
/// non-empty destination is refused before git runs, so nothing in it is
/// touched.
pub fn clone(git: &Git, url: &str, destination: &Path) -> Result<Repository, GitError> {
    if url.trim().is_empty() {
        return Err(GitError::new(GitErrorKind::InvalidUrl, "the URL is empty"));
    }
    if !destination.is_absolute() {
        return Err(GitError::new(
            GitErrorKind::Failed,
            format!("{} is not an absolute path", destination.display()),
        ));
    }
    if is_occupied(destination) {
        return Err(GitError::new(
            GitErrorKind::DestinationExists,
            format!(
                "{} exists and is not an empty folder",
                destination.display()
            ),
        ));
    }
    let parent = destination
        .parent()
        .filter(|parent| parent.is_dir())
        .ok_or_else(|| {
            GitError::new(
                GitErrorKind::Failed,
                format!(
                    "the folder that should hold {} does not exist",
                    destination.display()
                ),
            )
        })?;
    // `--` keeps a URL starting with a dash from being read as an option.
    git.run(
        parent,
        [
            OsStr::new("clone"),
            OsStr::new("--"),
            OsStr::new(url),
            destination.as_os_str(),
        ],
        Reach::Network,
    )?;
    inspect(git, destination)
}

/// Whether `destination` holds something a clone would overwrite: a file,
/// or a folder with anything in it.
fn is_occupied(destination: &Path) -> bool {
    match fs::read_dir(destination) {
        Ok(mut entries) => entries.next().is_some(),
        Err(_) => destination.exists(),
    }
}

/// `rev-parse --show-toplevel` prints the root and one newline. Only that
/// newline goes: a folder name may end with spaces.
fn parse_toplevel(stdout: &str) -> Result<PathBuf, GitError> {
    let root = stdout.strip_suffix('\n').unwrap_or(stdout);
    if root.is_empty() {
        return Err(GitError::new(
            GitErrorKind::NotARepository,
            "git found no work tree root",
        ));
    }
    Ok(PathBuf::from(root))
}

/// HEAD from `symbolic-ref -q HEAD` (the branch it names, if any) and
/// `rev-parse --verify -q HEAD` (the commit, if any).
fn parse_head(symbolic: Option<&str>, commit: Option<&str>) -> Result<Head, GitError> {
    let branch = symbolic.map(|reference| {
        let reference = reference.trim();
        reference
            .strip_prefix(BRANCH_REF_PREFIX)
            .unwrap_or(reference)
            .to_owned()
    });
    let sha = commit.map(|sha| sha.trim().to_owned());
    match (branch, sha) {
        (Some(name), Some(_)) => Ok(Head::Branch { name }),
        (Some(branch), None) => Ok(Head::Unborn { branch }),
        (None, Some(sha)) => Ok(Head::Detached { sha }),
        (None, None) => Err(GitError::new(
            GitErrorKind::Failed,
            "HEAD names neither a branch nor a commit",
        )),
    }
}

fn folder_name(root: &Path) -> Result<String, GitError> {
    root.file_name()
        .and_then(OsStr::to_str)
        .map(str::to_owned)
        .ok_or_else(|| {
            GitError::new(
                GitErrorKind::Failed,
                format!("{} has no folder name", root.display()),
            )
        })
}

fn path_text(path: &Path) -> Result<String, GitError> {
    path.to_str().map(str::to_owned).ok_or_else(|| {
        GitError::new(
            GitErrorKind::Failed,
            format!("{} is not valid UTF-8", path.display()),
        )
    })
}

#[cfg(test)]
mod tests {
    use std::process::Command;

    use super::*;

    const SHA: &str = "4b825dc642cb6eb9a060e54bf8d69288fbee4904";

    #[test]
    fn parses_the_root_without_its_newline_only() {
        assert_eq!(
            parse_toplevel("/Users/me/my repo \n").unwrap(),
            PathBuf::from("/Users/me/my repo ")
        );
    }

    #[test]
    fn refuses_an_empty_root() {
        assert_eq!(
            parse_toplevel("\n").unwrap_err().kind,
            GitErrorKind::NotARepository
        );
    }

    #[test]
    fn parses_a_branch() {
        assert_eq!(
            parse_head(Some("refs/heads/feat/tabs\n"), Some(&format!("{SHA}\n"))).unwrap(),
            Head::Branch {
                name: "feat/tabs".to_owned()
            }
        );
    }

    #[test]
    fn parses_a_detached_head() {
        assert_eq!(
            parse_head(None, Some(&format!("{SHA}\n"))).unwrap(),
            Head::Detached {
                sha: SHA.to_owned()
            }
        );
    }

    #[test]
    fn parses_an_unborn_branch() {
        assert_eq!(
            parse_head(Some("refs/heads/main\n"), None).unwrap(),
            Head::Unborn {
                branch: "main".to_owned()
            }
        );
    }

    #[test]
    fn refuses_a_head_with_neither_branch_nor_commit() {
        assert_eq!(
            parse_head(None, None).unwrap_err().kind,
            GitErrorKind::Failed
        );
    }

    #[test]
    fn serializes_head_as_a_tagged_union() {
        let head = Head::Detached {
            sha: SHA.to_owned(),
        };

        assert_eq!(
            serde_json::to_value(head).unwrap(),
            serde_json::json!({ "kind": "detached", "sha": SHA })
        );
    }

    // Integration: real git in temporary folders.

    /// Runs git in `dir` with an identity and settings of its own, so the
    /// user's global configuration does not change what a test sees.
    fn git_in(dir: &Path, args: &[&str]) -> String {
        let output = Command::new("git")
            .arg("-C")
            .arg(dir)
            .args([
                "-c",
                "user.name=GitZourite Test",
                "-c",
                "user.email=test@gitzourite.invalid",
                "-c",
                "init.defaultBranch=main",
                "-c",
                "commit.gpgsign=false",
            ])
            .args(args)
            .env("LC_ALL", "C")
            .output()
            .unwrap();
        assert!(
            output.status.success(),
            "git {args:?} failed: {}",
            String::from_utf8_lossy(&output.stderr)
        );
        String::from_utf8(output.stdout).unwrap()
    }

    fn repository_with_a_commit(dir: &Path) {
        git_in(dir, &["init", "-q"]);
        git_in(dir, &["commit", "-q", "--allow-empty", "-m", "first"]);
    }

    fn real(path: &Path) -> String {
        fs::canonicalize(path).unwrap().to_str().unwrap().to_owned()
    }

    fn git() -> Git {
        Git::locate().unwrap()
    }

    #[test]
    fn inspects_a_repository_on_a_branch() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path().join("canopee");
        fs::create_dir(&root).unwrap();
        repository_with_a_commit(&root);

        let repository = inspect(&git(), &root).unwrap();

        assert_eq!(repository.path, real(&root));
        assert_eq!(repository.name, "canopee");
        assert_eq!(
            repository.head,
            Head::Branch {
                name: "main".to_owned()
            }
        );
    }

    #[test]
    fn opens_the_repository_around_a_subfolder() {
        let dir = tempfile::tempdir().unwrap();
        repository_with_a_commit(dir.path());
        let nested = dir.path().join("src").join("deep");
        fs::create_dir_all(&nested).unwrap();

        let repository = inspect(&git(), &nested).unwrap();

        assert_eq!(repository.path, real(dir.path()));
    }

    #[test]
    fn inspects_a_detached_head() {
        let dir = tempfile::tempdir().unwrap();
        repository_with_a_commit(dir.path());
        let sha = git_in(dir.path(), &["rev-parse", "HEAD"]).trim().to_owned();
        git_in(dir.path(), &["checkout", "-q", "--detach"]);

        let repository = inspect(&git(), dir.path()).unwrap();

        assert_eq!(repository.head, Head::Detached { sha });
    }

    #[test]
    fn inspects_an_unborn_branch() {
        let dir = tempfile::tempdir().unwrap();
        git_in(dir.path(), &["init", "-q"]);

        let repository = inspect(&git(), dir.path()).unwrap();

        assert_eq!(
            repository.head,
            Head::Unborn {
                branch: "main".to_owned()
            }
        );
    }

    #[test]
    fn refuses_a_folder_outside_any_repository() {
        let dir = tempfile::tempdir().unwrap();

        let error = inspect(&git(), dir.path()).unwrap_err();

        assert_eq!(error.kind, GitErrorKind::NotARepository);
    }

    #[test]
    fn refuses_a_folder_that_does_not_exist() {
        let dir = tempfile::tempdir().unwrap();

        let error = inspect(&git(), &dir.path().join("gone")).unwrap_err();

        assert_eq!(error.kind, GitErrorKind::NotARepository);
    }

    #[test]
    fn clones_a_local_bare_repository_by_its_path() {
        let dir = tempfile::tempdir().unwrap();
        let source = dir.path().join("source");
        fs::create_dir(&source).unwrap();
        repository_with_a_commit(&source);
        let bare = dir.path().join("origin.git");
        git_in(
            dir.path(),
            &[
                "clone",
                "-q",
                "--bare",
                source.to_str().unwrap(),
                bare.to_str().unwrap(),
            ],
        );
        let destination = dir.path().join("clone");

        let repository = clone(&git(), bare.to_str().unwrap(), &destination).unwrap();

        assert_eq!(repository.path, real(&destination));
        assert_eq!(repository.name, "clone");
        assert_eq!(
            repository.head,
            Head::Branch {
                name: "main".to_owned()
            }
        );
    }

    #[test]
    fn clones_into_an_existing_empty_folder() {
        let dir = tempfile::tempdir().unwrap();
        let source = dir.path().join("source");
        fs::create_dir(&source).unwrap();
        repository_with_a_commit(&source);
        let destination = dir.path().join("empty");
        fs::create_dir(&destination).unwrap();

        let repository = clone(&git(), source.to_str().unwrap(), &destination).unwrap();

        assert_eq!(repository.name, "empty");
    }

    #[test]
    fn refuses_a_destination_that_is_not_empty_before_running_git() {
        let dir = tempfile::tempdir().unwrap();
        let destination = dir.path().join("taken");
        fs::create_dir(&destination).unwrap();
        fs::write(destination.join("notes.txt"), "keep me").unwrap();

        let error = clone(&git(), "/does/not/matter", &destination).unwrap_err();

        assert_eq!(error.kind, GitErrorKind::DestinationExists);
        assert_eq!(
            fs::read_to_string(destination.join("notes.txt")).unwrap(),
            "keep me"
        );
    }

    #[test]
    fn reports_a_path_without_a_repository_as_an_invalid_url() {
        let dir = tempfile::tempdir().unwrap();
        let nothing = dir.path().join("nothing");
        fs::create_dir(&nothing).unwrap();

        let error =
            clone(&git(), nothing.to_str().unwrap(), &dir.path().join("clone")).unwrap_err();

        assert_eq!(error.kind, GitErrorKind::InvalidUrl);
        assert!(error.details.is_some());
    }

    #[test]
    fn refuses_an_empty_url() {
        let dir = tempfile::tempdir().unwrap();

        let error = clone(&git(), "  ", &dir.path().join("clone")).unwrap_err();

        assert_eq!(error.kind, GitErrorKind::InvalidUrl);
    }

    #[test]
    fn refuses_a_destination_whose_parent_is_missing() {
        let dir = tempfile::tempdir().unwrap();

        let error = clone(&git(), "/x", &dir.path().join("a").join("b")).unwrap_err();

        assert_eq!(error.kind, GitErrorKind::Failed);
    }
}

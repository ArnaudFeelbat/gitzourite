use std::ffi::OsStr;
use std::fs;
use std::io;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

use super::branches::{self, LOCAL_BRANCH_PREFIX};
use super::commit;
use super::error::{GitError, GitErrorKind, classify_stderr};
use super::repository::{self, Repository};
use super::runner::{Git, Reach};

// Matched against `git worktree add`'s stderr under `LC_ALL=C`, after the
// checks made before it runs: only a race (something changed in between)
// reaches them.
/// `'x' is already used by worktree at` (git 2.42 and later) and `'x' is
/// already checked out at` (before).
const CHECKED_OUT: &[&str] = &[
    "is already used by worktree at",
    "is already checked out at",
];
const BRANCH_EXISTS: &str = "a branch named";
const PATH_EXISTS: &str = "already exists";
// Matched against `git worktree remove`'s stderr under `LC_ALL=C`: `'x'
// contains modified or untracked files, use --force to delete it` and `'x'
// is not a working tree`.
const DIRTY: &str = "contains modified or untracked files";
const NOT_A_WORKTREE: &str = "is not a working tree";

/// A work tree of the repository: the main one or a linked one, as `git
/// worktree list` describes it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Worktree {
    /// Its root, absolute, as git keeps it.
    pub path: String,
    /// The local branch checked out there; `None` when HEAD is detached
    /// there, or for a bare repository.
    pub branch: Option<String>,
}

/// What a new work tree checks out.
#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(tag = "kind", rename_all = "kebab-case")]
pub enum WorktreeStart {
    /// The commit, as a detached HEAD. A full sha or a unique prefix.
    Detached { commit: String },
    /// An existing local branch, checked out nowhere else.
    Branch { branch: String },
    /// A new branch, made at the commit.
    NewBranch { branch: String, commit: String },
}

/// Every work tree of the repository at `dir`, the main one first, as
/// `git worktree list --porcelain -z` gives them.
pub fn list(git: &Git, dir: &Path) -> Result<Vec<Worktree>, GitError> {
    let stdout = git.run(dir, ["worktree", "list", "--porcelain", "-z"], Reach::Local)?;
    parse_list(&stdout)
}

/// Adds a work tree at `destination` (absolute, not existing yet or an
/// empty folder, in an existing folder) checking out `start`, then
/// inspects it. Every refusal that can be told before git runs is, so a
/// failed add leaves nothing behind.
pub fn add(
    git: &Git,
    dir: &Path,
    destination: &Path,
    start: &WorktreeStart,
) -> Result<Repository, GitError> {
    require_free_destination(destination)?;
    let target = match start {
        WorktreeStart::Detached { commit } => Target::Detached(commit::resolve(git, dir, commit)?),
        WorktreeStart::Branch { branch } => {
            branches::validate_name(git, dir, branch)?;
            branches::require_local_branch(git, dir, branch)?;
            if let Some(holder) = list(git, dir)?
                .into_iter()
                .find(|worktree| worktree.branch.as_deref() == Some(branch.as_str()))
            {
                return Err(GitError::new(
                    GitErrorKind::CurrentBranch,
                    format!("{branch} is checked out at {}", holder.path),
                ));
            }
            Target::Branch(branch)
        }
        WorktreeStart::NewBranch { branch, commit } => {
            branches::validate_name(git, dir, branch)?;
            if branches::local_branch_exists(git, dir, branch)? {
                return Err(GitError::new(
                    GitErrorKind::BranchExists,
                    format!("a branch named {branch} already exists"),
                ));
            }
            Target::NewBranch(branch, commit::resolve(git, dir, commit)?)
        }
    };
    let output = git.output(dir, target.arguments(destination), Reach::Local)?;
    if !output.success {
        return Err(GitError::new(
            add_failure_kind(&output.stderr),
            format!("git worktree add {} failed", destination.display()),
        )
        .with_details(output.stderr));
    }
    repository::inspect(git, destination)
}

/// Removes the work tree at `worktree`, linked to the repository at `dir`:
/// its folder goes, its branch stays.
///
/// Without `force`, runs `git worktree remove -- <worktree>`, which refuses
/// a work tree with modified or untracked files (`WorktreeDirty`), a locked
/// one, one holding submodules, the main work tree, and a path that is not
/// a work tree of the repository (`NotFound`).
///
/// With `force`, see `force_remove`: whatever git still refuses, the folder
/// is deleted and git told to forget it, but only for a linked work tree
/// that `git worktree list` names.
pub fn remove(git: &Git, dir: &Path, worktree: &Path, force: bool) -> Result<(), GitError> {
    if force {
        return force_remove(git, dir, worktree);
    }
    let output = git.output(dir, remove_arguments(worktree, false), Reach::Local)?;
    if !output.success {
        return Err(GitError::new(
            remove_failure_kind(&output.stderr),
            format!("git worktree remove {} failed", worktree.display()),
        )
        .with_details(output.stderr));
    }
    Ok(())
}

/// A forced removal, which must not fail on what a user asking for it
/// expects gone:
/// 1. `worktree` must be a linked work tree of the repository, as `git
///    worktree list` names it (`NotFound` otherwise), and not the main one
///    nor a folder holding it (`Failed`). Nothing else is ever deleted.
/// 2. `git worktree remove --force --force`, twice to override a lock.
/// 3. If git still refuses (submodules, a folder already gone, a folder it
///    could not delete), the folder is deleted here, its lock dropped, and
///    `git worktree prune` makes git forget it. A folder that cannot be
///    deleted fails with the reason and git's stderr in the details.
fn force_remove(git: &Git, dir: &Path, worktree: &Path) -> Result<(), GitError> {
    let linked = linked_worktree(git, dir, worktree)?;
    let output = git.output(dir, remove_arguments(&linked, true), Reach::Local)?;
    if output.success {
        return Ok(());
    }
    delete_and_forget(git, dir, &linked, &output.stderr)
}

/// What a forced removal falls back on once git refused it (`refusal` is
/// its stderr), for older git versions that will not remove a work tree
/// holding submodules or whose folder is gone, and a folder git could not
/// delete: the folder `linked` is deleted here, its lock dropped, and `git
/// worktree prune` forgets it.
fn delete_and_forget(git: &Git, dir: &Path, linked: &Path, refusal: &str) -> Result<(), GitError> {
    if let Err(error) = fs::remove_dir_all(linked)
        && error.kind() != io::ErrorKind::NotFound
    {
        return Err(GitError::new(
            GitErrorKind::Failed,
            format!("could not delete the folder {}", linked.display()),
        )
        .with_details(format!("{error}\n{refusal}")));
    }
    // Prune skips a locked work tree; unlocking one that is not locked
    // fails, which says nothing here.
    git.output(
        dir,
        [
            OsStr::new("worktree"),
            OsStr::new("unlock"),
            OsStr::new("--"),
            linked.as_os_str(),
        ],
        Reach::Local,
    )?;
    git.run(dir, ["worktree", "prune"], Reach::Local)?;
    if find_linked(&list(git, dir)?, linked).is_some() {
        return Err(GitError::new(
            GitErrorKind::Failed,
            format!("git still lists the work tree {}", linked.display()),
        )
        .with_details(refusal));
    }
    Ok(())
}

/// The linked work tree of the repository at `dir` that `worktree` names,
/// as git lists it: the only path a forced removal may delete.
fn linked_worktree(git: &Git, dir: &Path, worktree: &Path) -> Result<PathBuf, GitError> {
    let worktrees = list(git, dir)?;
    let wanted = comparable(worktree);
    let is_main = worktrees
        .first()
        .map(|main| comparable(Path::new(&main.path)))
        .is_some_and(|main| main.starts_with(&wanted));
    if is_main {
        return Err(GitError::new(
            GitErrorKind::Failed,
            format!(
                "{} is the main work tree, or holds it, and is never removed",
                worktree.display()
            ),
        ));
    }
    find_linked(&worktrees, worktree).ok_or_else(|| {
        GitError::new(
            GitErrorKind::NotFound,
            format!("{} is not a linked work tree", worktree.display()),
        )
    })
}

/// The linked work tree (any but the first, the main one) at `worktree`,
/// paths compared once resolved.
fn find_linked(worktrees: &[Worktree], worktree: &Path) -> Option<PathBuf> {
    let wanted = comparable(worktree);
    worktrees
        .iter()
        .skip(1)
        .map(|linked| PathBuf::from(&linked.path))
        .find(|linked| comparable(linked) == wanted)
}

/// `path` with its symbolic links resolved, so two spellings of one folder
/// compare equal; for a folder already gone, its parent resolved.
fn comparable(path: &Path) -> PathBuf {
    fs::canonicalize(path).unwrap_or_else(|_| {
        match (path.parent().map(fs::canonicalize), path.file_name()) {
            (Some(Ok(parent)), Some(name)) => parent.join(name),
            _ => path.to_path_buf(),
        }
    })
}

/// The path comes after `--`, so a folder named like an option stays a
/// path.
fn remove_arguments(worktree: &Path, force: bool) -> Vec<&OsStr> {
    let mut arguments = vec![OsStr::new("worktree"), OsStr::new("remove")];
    if force {
        // Twice: once for modified or untracked files, once for a lock.
        arguments.extend([OsStr::new("--force"), OsStr::new("--force")]);
    }
    arguments.extend([OsStr::new("--"), worktree.as_os_str()]);
    arguments
}

/// The kind of a refused `git worktree remove`, from its stderr.
fn remove_failure_kind(stderr: &str) -> GitErrorKind {
    if stderr.contains(DIRTY) {
        GitErrorKind::WorktreeDirty
    } else if stderr.contains(NOT_A_WORKTREE) {
        GitErrorKind::NotFound
    } else {
        classify_stderr(stderr)
    }
}

/// What `git worktree add` is given, once checked.
enum Target<'a> {
    Detached(String),
    Branch(&'a str),
    NewBranch(&'a str, String),
}

impl Target<'_> {
    /// `git worktree add [--detach] [-b <new>] -- <path> <commit-ish>`. The
    /// path and the commit-ish come after `--`, so neither is read as an
    /// option; a branch name never starts with a dash (`validate_name`),
    /// and a commit is hex.
    fn arguments<'s>(&'s self, destination: &'s Path) -> Vec<&'s OsStr> {
        let mut arguments = vec![OsStr::new("worktree"), OsStr::new("add")];
        let commit_ish = match self {
            Self::Detached(sha) => {
                arguments.push(OsStr::new("--detach"));
                sha.as_str()
            }
            // The short name: given `refs/heads/<name>`, git would detach
            // HEAD at its commit instead of checking the branch out.
            Self::Branch(name) => name,
            Self::NewBranch(name, sha) => {
                arguments.extend([OsStr::new("-b"), OsStr::new(*name)]);
                sha.as_str()
            }
        };
        arguments.extend([
            OsStr::new("--"),
            destination.as_os_str(),
            OsStr::new(commit_ish),
        ]);
        arguments
    }
}

fn require_free_destination(destination: &Path) -> Result<(), GitError> {
    if !destination.is_absolute() {
        return Err(GitError::new(
            GitErrorKind::Failed,
            format!("{} is not an absolute path", destination.display()),
        ));
    }
    if repository::is_occupied(destination) {
        return Err(GitError::new(
            GitErrorKind::DestinationExists,
            format!(
                "{} exists and is not an empty folder",
                destination.display()
            ),
        ));
    }
    if !destination.parent().is_some_and(Path::is_dir) {
        return Err(GitError::new(
            GitErrorKind::Failed,
            format!(
                "the folder that should hold {} does not exist",
                destination.display()
            ),
        ));
    }
    Ok(())
}

/// The kind of a refused `git worktree add`, from its stderr. The branch
/// phrases come first: they also say `already`.
fn add_failure_kind(stderr: &str) -> GitErrorKind {
    if CHECKED_OUT.iter().any(|phrase| stderr.contains(phrase)) {
        GitErrorKind::CurrentBranch
    } else if stderr.contains(BRANCH_EXISTS) && stderr.contains(PATH_EXISTS) {
        GitErrorKind::BranchExists
    } else if stderr.contains(PATH_EXISTS) {
        GitErrorKind::DestinationExists
    } else {
        classify_stderr(stderr)
    }
}

/// `--porcelain -z`: one record per work tree, its attributes each ended by
/// NUL, the record by one more. `worktree <path>` opens it; `branch
/// <ref>` names its branch; `detached`, `bare`, `locked` and `prunable`
/// (with their reasons) say nothing the menu needs.
fn parse_list(stdout: &str) -> Result<Vec<Worktree>, GitError> {
    let malformed = |what: &str| {
        GitError::new(
            GitErrorKind::Failed,
            format!("git worktree list printed {what}"),
        )
    };
    stdout
        .split("\0\0")
        .filter(|record| !record.is_empty())
        .map(|record| {
            let mut attributes = record.split('\0');
            let path = attributes
                .next()
                .and_then(|first| first.strip_prefix("worktree "))
                .filter(|path| !path.is_empty())
                .ok_or_else(|| malformed("a record that names no work tree"))?;
            let branch = attributes
                .find_map(|attribute| attribute.strip_prefix("branch "))
                .map(|reference| {
                    reference
                        .strip_prefix(LOCAL_BRANCH_PREFIX)
                        .ok_or_else(|| malformed("a branch outside refs/heads/"))
                        .map(str::to_owned)
                })
                .transpose()?;
            Ok(Worktree {
                path: path.to_owned(),
                branch,
            })
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use std::fs;
    use std::path::PathBuf;

    use super::super::repository::Head;
    use super::super::testing::{git_in, repository as configured_repository, rev_parse};
    use super::*;

    const SHA: &str = "4b825dc642cb6eb9a060e54bf8d69288fbee4904";

    #[test]
    fn parses_the_main_and_linked_work_trees() {
        let stdout = format!(
            "worktree /a/repo\0HEAD {SHA}\0branch refs/heads/main\0\0\
             worktree /a/detached\0HEAD {SHA}\0detached\0\0\
             worktree /a/feat\0HEAD {SHA}\0branch refs/heads/feat/x\0locked\0\0\
             worktree /a/gone\0HEAD {SHA}\0branch refs/heads/old\0prunable gitdir file points to non-existent location\0\0"
        );

        assert_eq!(
            parse_list(&stdout).unwrap(),
            vec![
                Worktree {
                    path: "/a/repo".to_owned(),
                    branch: Some("main".to_owned()),
                },
                Worktree {
                    path: "/a/detached".to_owned(),
                    branch: None,
                },
                Worktree {
                    path: "/a/feat".to_owned(),
                    branch: Some("feat/x".to_owned()),
                },
                Worktree {
                    path: "/a/gone".to_owned(),
                    branch: Some("old".to_owned()),
                },
            ]
        );
    }

    #[test]
    fn parses_a_bare_main_repository_as_holding_no_branch() {
        assert_eq!(
            parse_list("worktree /a/repo.git\0bare\0\0").unwrap(),
            vec![Worktree {
                path: "/a/repo.git".to_owned(),
                branch: None,
            }]
        );
    }

    #[test]
    fn refuses_a_record_that_names_no_work_tree() {
        assert_eq!(
            parse_list(&format!("HEAD {SHA}\0\0")).unwrap_err().kind,
            GitErrorKind::Failed
        );
    }

    #[test]
    fn reads_the_refusals_of_worktree_add() {
        assert_eq!(
            add_failure_kind("fatal: 'main' is already used by worktree at '/a/repo'\n"),
            GitErrorKind::CurrentBranch
        );
        assert_eq!(
            add_failure_kind("fatal: 'main' is already checked out at '/a/repo'\n"),
            GitErrorKind::CurrentBranch
        );
        assert_eq!(
            add_failure_kind("fatal: a branch named 'nb' already exists\n"),
            GitErrorKind::BranchExists
        );
        assert_eq!(
            add_failure_kind("fatal: '../d7' already exists\n"),
            GitErrorKind::DestinationExists
        );
    }

    #[test]
    fn puts_the_path_and_the_commit_after_the_end_of_options() {
        let destination = PathBuf::from("/a/-wt");
        let target = Target::NewBranch("feat/x", SHA.to_owned());

        assert_eq!(
            target.arguments(&destination),
            ["worktree", "add", "-b", "feat/x", "--", "/a/-wt", SHA]
                .map(OsStr::new)
                .to_vec()
        );
        assert_eq!(
            Target::Detached(SHA.to_owned()).arguments(&destination),
            ["worktree", "add", "--detach", "--", "/a/-wt", SHA]
                .map(OsStr::new)
                .to_vec()
        );
    }

    #[test]
    fn reads_the_refusals_of_worktree_remove() {
        assert_eq!(
            remove_failure_kind(
                "fatal: '/a/wt' contains modified or untracked files, use --force to delete it\n"
            ),
            GitErrorKind::WorktreeDirty
        );
        assert_eq!(
            remove_failure_kind("fatal: '/a/nope' is not a working tree\n"),
            GitErrorKind::NotFound
        );
        assert_eq!(
            remove_failure_kind("fatal: '/a/repo' is a main working tree\n"),
            GitErrorKind::Failed
        );
        assert_eq!(
            remove_failure_kind(
                "fatal: cannot remove a locked working tree;\nuse 'remove -f -f' to override or unlock first\n"
            ),
            GitErrorKind::Failed
        );
    }

    #[test]
    fn puts_the_removed_path_after_the_end_of_options() {
        let worktree = PathBuf::from("/a/-wt");

        assert_eq!(
            remove_arguments(&worktree, false),
            ["worktree", "remove", "--", "/a/-wt"]
                .map(OsStr::new)
                .to_vec()
        );
        assert_eq!(
            remove_arguments(&worktree, true),
            ["worktree", "remove", "--force", "--force", "--", "/a/-wt"]
                .map(OsStr::new)
                .to_vec()
        );
    }

    // Integration: real git in temporary folders.

    fn git() -> Git {
        Git::locate().unwrap()
    }

    fn real(path: &Path) -> String {
        fs::canonicalize(path).unwrap().to_str().unwrap().to_owned()
    }

    /// A repository on `main` with one commit and a branch `feat/x` on it,
    /// and where its new work trees go.
    fn setup(dir: &Path) -> (PathBuf, String) {
        let repo = configured_repository(dir);
        git_in(&repo, &["branch", "feat/x"]);
        let sha = rev_parse(&repo, "HEAD");
        (repo, sha)
    }

    #[test]
    fn adds_a_work_tree_on_the_commit_detached() {
        let dir = tempfile::tempdir().unwrap();
        let (repo, sha) = setup(dir.path());
        let destination = dir.path().join("detached");

        let added = add(
            &git(),
            &repo,
            &destination,
            &WorktreeStart::Detached {
                commit: sha[..7].to_owned(),
            },
        )
        .unwrap();

        assert_eq!(added.path, real(&destination));
        assert_eq!(added.name, "detached");
        assert_eq!(added.head, Head::Detached { sha });
    }

    #[test]
    fn adds_a_work_tree_on_an_existing_branch_and_lists_it() {
        let dir = tempfile::tempdir().unwrap();
        let (repo, _) = setup(dir.path());
        let destination = dir.path().join("feat-x");

        let added = add(
            &git(),
            &repo,
            &destination,
            &WorktreeStart::Branch {
                branch: "feat/x".to_owned(),
            },
        )
        .unwrap();

        assert_eq!(
            added.head,
            Head::Branch {
                name: "feat/x".to_owned()
            }
        );
        assert_eq!(
            list(&git(), &repo).unwrap(),
            vec![
                Worktree {
                    path: real(&repo),
                    branch: Some("main".to_owned()),
                },
                Worktree {
                    path: real(&destination),
                    branch: Some("feat/x".to_owned()),
                },
            ]
        );
    }

    #[test]
    fn adds_a_work_tree_on_a_new_branch_at_the_commit() {
        let dir = tempfile::tempdir().unwrap();
        let (repo, sha) = setup(dir.path());
        git_in(&repo, &["commit", "-q", "--allow-empty", "-m", "later"]);
        let destination = dir.path().join("new");

        let added = add(
            &git(),
            &repo,
            &destination,
            &WorktreeStart::NewBranch {
                branch: "feat/new".to_owned(),
                commit: sha.clone(),
            },
        )
        .unwrap();

        assert_eq!(
            added.head,
            Head::Branch {
                name: "feat/new".to_owned()
            }
        );
        assert_eq!(rev_parse(&repo, "refs/heads/feat/new"), sha);
    }

    #[test]
    fn refuses_a_branch_checked_out_in_the_main_work_tree() {
        let dir = tempfile::tempdir().unwrap();
        let (repo, _) = setup(dir.path());
        let destination = dir.path().join("main");

        let error = add(
            &git(),
            &repo,
            &destination,
            &WorktreeStart::Branch {
                branch: "main".to_owned(),
            },
        )
        .unwrap_err();

        assert_eq!(error.kind, GitErrorKind::CurrentBranch);
        assert!(!destination.exists());
    }

    #[test]
    fn refuses_a_branch_checked_out_in_another_work_tree() {
        let dir = tempfile::tempdir().unwrap();
        let (repo, _) = setup(dir.path());
        let feat = WorktreeStart::Branch {
            branch: "feat/x".to_owned(),
        };
        add(&git(), &repo, &dir.path().join("first"), &feat).unwrap();

        let error = add(&git(), &repo, &dir.path().join("second"), &feat).unwrap_err();

        assert_eq!(error.kind, GitErrorKind::CurrentBranch);
    }

    #[test]
    fn refuses_a_destination_that_is_not_empty_before_running_git() {
        let dir = tempfile::tempdir().unwrap();
        let (repo, sha) = setup(dir.path());
        let destination = dir.path().join("taken");
        fs::create_dir(&destination).unwrap();
        fs::write(destination.join("notes.txt"), "keep me").unwrap();

        let error = add(
            &git(),
            &repo,
            &destination,
            &WorktreeStart::Detached { commit: sha },
        )
        .unwrap_err();

        assert_eq!(error.kind, GitErrorKind::DestinationExists);
        assert_eq!(
            fs::read_to_string(destination.join("notes.txt")).unwrap(),
            "keep me"
        );
        assert_eq!(list(&git(), &repo).unwrap().len(), 1);
    }

    #[test]
    fn adds_a_work_tree_into_an_empty_folder() {
        let dir = tempfile::tempdir().unwrap();
        let (repo, sha) = setup(dir.path());
        let destination = dir.path().join("empty");
        fs::create_dir(&destination).unwrap();

        let added = add(
            &git(),
            &repo,
            &destination,
            &WorktreeStart::Detached { commit: sha },
        )
        .unwrap();

        assert_eq!(added.name, "empty");
    }

    #[test]
    fn refuses_a_new_branch_whose_name_is_taken() {
        let dir = tempfile::tempdir().unwrap();
        let (repo, sha) = setup(dir.path());

        let error = add(
            &git(),
            &repo,
            &dir.path().join("wt"),
            &WorktreeStart::NewBranch {
                branch: "feat/x".to_owned(),
                commit: sha,
            },
        )
        .unwrap_err();

        assert_eq!(error.kind, GitErrorKind::BranchExists);
    }

    #[test]
    fn refuses_an_invalid_branch_name_without_reading_it_as_an_option() {
        let dir = tempfile::tempdir().unwrap();
        let (repo, sha) = setup(dir.path());

        let invalid = add(
            &git(),
            &repo,
            &dir.path().join("wt"),
            &WorktreeStart::NewBranch {
                branch: "bad..name".to_owned(),
                commit: sha.clone(),
            },
        )
        .unwrap_err();
        let option = add(
            &git(),
            &repo,
            &dir.path().join("wt"),
            &WorktreeStart::NewBranch {
                branch: "--force".to_owned(),
                commit: sha,
            },
        )
        .unwrap_err();

        assert_eq!(invalid.kind, GitErrorKind::InvalidBranchName);
        assert_eq!(option.kind, GitErrorKind::InvalidBranchName);
    }

    #[test]
    fn refuses_a_branch_that_does_not_exist() {
        let dir = tempfile::tempdir().unwrap();
        let (repo, _) = setup(dir.path());

        let error = add(
            &git(),
            &repo,
            &dir.path().join("wt"),
            &WorktreeStart::Branch {
                branch: "nope".to_owned(),
            },
        )
        .unwrap_err();

        assert_eq!(error.kind, GitErrorKind::NotFound);
    }

    #[test]
    fn refuses_a_commit_that_is_not_hex() {
        let dir = tempfile::tempdir().unwrap();
        let (repo, _) = setup(dir.path());

        let error = add(
            &git(),
            &repo,
            &dir.path().join("wt"),
            &WorktreeStart::Detached {
                commit: "main".to_owned(),
            },
        )
        .unwrap_err();

        assert_eq!(error.kind, GitErrorKind::NotFound);
    }

    /// A work tree on `feat/x`, linked to the repository of `setup`.
    fn linked(repo: &Path, dir: &Path) -> PathBuf {
        let destination = dir.join("feat-x");
        add(
            &git(),
            repo,
            &destination,
            &WorktreeStart::Branch {
                branch: "feat/x".to_owned(),
            },
        )
        .unwrap();
        destination
    }

    #[test]
    fn removes_a_clean_linked_work_tree_and_keeps_its_branch() {
        let dir = tempfile::tempdir().unwrap();
        let (repo, _) = setup(dir.path());
        let worktree = linked(&repo, dir.path());

        remove(&git(), &repo, &worktree, false).unwrap();

        assert!(!worktree.exists());
        assert_eq!(
            list(&git(), &repo).unwrap(),
            vec![Worktree {
                path: real(&repo),
                branch: Some("main".to_owned()),
            }]
        );
        assert!(branches::local_branch_exists(&git(), &repo, "feat/x").unwrap());
    }

    #[test]
    fn refuses_a_dirty_linked_work_tree_and_leaves_it() {
        let dir = tempfile::tempdir().unwrap();
        let (repo, _) = setup(dir.path());
        let worktree = linked(&repo, dir.path());
        fs::write(worktree.join("notes.txt"), "keep me").unwrap();

        let error = remove(&git(), &repo, &worktree, false).unwrap_err();

        assert_eq!(error.kind, GitErrorKind::WorktreeDirty);
        assert!(
            error
                .details
                .is_some_and(|details| details.contains("--force"))
        );
        assert_eq!(
            fs::read_to_string(worktree.join("notes.txt")).unwrap(),
            "keep me"
        );
        assert_eq!(list(&git(), &repo).unwrap().len(), 2);
    }

    #[test]
    fn removes_a_dirty_linked_work_tree_when_forced() {
        let dir = tempfile::tempdir().unwrap();
        let (repo, _) = setup(dir.path());
        let worktree = linked(&repo, dir.path());
        fs::write(worktree.join("notes.txt"), "drop me").unwrap();

        remove(&git(), &repo, &worktree, true).unwrap();

        assert!(!worktree.exists());
        assert_eq!(list(&git(), &repo).unwrap().len(), 1);
    }

    #[test]
    fn refuses_the_main_work_tree_even_forced() {
        let dir = tempfile::tempdir().unwrap();
        let (repo, _) = setup(dir.path());

        let forced = remove(&git(), &repo, &repo, true).unwrap_err();
        let unforced = remove(&git(), &repo, &repo, false).unwrap_err();

        assert_eq!(forced.kind, GitErrorKind::Failed);
        assert_eq!(unforced.kind, GitErrorKind::Failed);
        assert!(repo.join(".git").exists());
        assert!(repo.join("shared.txt").exists());
    }

    #[test]
    fn refuses_a_folder_holding_the_main_work_tree_even_forced() {
        let dir = tempfile::tempdir().unwrap();
        let (repo, _) = setup(dir.path());

        let error = remove(&git(), &repo, dir.path(), true).unwrap_err();

        assert_eq!(error.kind, GitErrorKind::Failed);
        assert!(repo.join(".git").exists());
    }

    #[test]
    fn refuses_an_unrelated_folder_even_forced_and_deletes_nothing() {
        let dir = tempfile::tempdir().unwrap();
        let (repo, _) = setup(dir.path());
        let elsewhere = dir.path().join("elsewhere");
        fs::create_dir(&elsewhere).unwrap();
        fs::write(elsewhere.join("notes.txt"), "keep me").unwrap();

        let error = remove(&git(), &repo, &elsewhere, true).unwrap_err();

        assert_eq!(error.kind, GitErrorKind::NotFound);
        assert_eq!(
            fs::read_to_string(elsewhere.join("notes.txt")).unwrap(),
            "keep me"
        );
    }

    #[test]
    fn removes_a_locked_linked_work_tree_when_forced() {
        let dir = tempfile::tempdir().unwrap();
        let (repo, _) = setup(dir.path());
        let worktree = linked(&repo, dir.path());
        git_in(
            &repo,
            &["worktree", "lock", "--", worktree.to_str().unwrap()],
        );
        fs::write(worktree.join("notes.txt"), "drop me").unwrap();

        assert!(remove(&git(), &repo, &worktree, false).is_err());
        remove(&git(), &repo, &worktree, true).unwrap();

        assert!(!worktree.exists());
        assert_eq!(list(&git(), &repo).unwrap().len(), 1);
    }

    #[test]
    fn forgets_a_linked_work_tree_whose_folder_was_deleted_when_forced() {
        let dir = tempfile::tempdir().unwrap();
        let (repo, _) = setup(dir.path());
        let worktree = linked(&repo, dir.path());
        fs::remove_dir_all(&worktree).unwrap();

        remove(&git(), &repo, &worktree, true).unwrap();

        assert_eq!(list(&git(), &repo).unwrap().len(), 1);
        assert!(branches::local_branch_exists(&git(), &repo, "feat/x").unwrap());
    }

    #[test]
    fn forgets_a_locked_linked_work_tree_whose_folder_was_deleted_when_forced() {
        let dir = tempfile::tempdir().unwrap();
        let (repo, _) = setup(dir.path());
        let worktree = linked(&repo, dir.path());
        git_in(
            &repo,
            &["worktree", "lock", "--", worktree.to_str().unwrap()],
        );
        fs::remove_dir_all(&worktree).unwrap();

        remove(&git(), &repo, &worktree, true).unwrap();

        assert_eq!(list(&git(), &repo).unwrap().len(), 1);
    }

    #[test]
    fn removes_a_linked_work_tree_holding_a_submodule_when_forced() {
        let dir = tempfile::tempdir().unwrap();
        let (repo, _) = setup(dir.path());
        let library_parent = dir.path().join("library-parent");
        fs::create_dir(&library_parent).unwrap();
        let library = configured_repository(&library_parent);
        let worktree = linked(&repo, dir.path());
        git_in(
            &worktree,
            &[
                "-c",
                "protocol.file.allow=always",
                "submodule",
                "add",
                "-q",
                "--",
                library.to_str().unwrap(),
                "library",
            ],
        );
        assert!(worktree.join("library").join(".git").exists());

        remove(&git(), &repo, &worktree, true).unwrap();

        assert!(!worktree.exists());
        assert_eq!(list(&git(), &repo).unwrap().len(), 1);
        assert!(library.join(".git").exists());
    }

    #[test]
    fn refuses_a_folder_that_is_not_a_work_tree_of_the_repository() {
        let dir = tempfile::tempdir().unwrap();
        let (repo, _) = setup(dir.path());
        let elsewhere = dir.path().join("elsewhere");
        fs::create_dir(&elsewhere).unwrap();

        let error = remove(&git(), &repo, &elsewhere, false).unwrap_err();

        assert_eq!(error.kind, GitErrorKind::NotFound);
        assert!(elsewhere.exists());
    }

    #[test]
    fn deletes_and_forgets_a_locked_work_tree_git_refused() {
        let dir = tempfile::tempdir().unwrap();
        let (repo, _) = setup(dir.path());
        let worktree = linked(&repo, dir.path());
        git_in(
            &repo,
            &["worktree", "lock", "--", worktree.to_str().unwrap()],
        );
        fs::write(worktree.join("notes.txt"), "drop me").unwrap();

        delete_and_forget(&git(), &repo, &worktree, "fatal: refused\n").unwrap();

        assert!(!worktree.exists());
        assert_eq!(list(&git(), &repo).unwrap().len(), 1);
        assert!(branches::local_branch_exists(&git(), &repo, "feat/x").unwrap());
    }

    #[cfg(unix)]
    #[test]
    fn says_why_a_folder_it_could_not_delete_stays() {
        use std::os::unix::fs::PermissionsExt;

        let dir = tempfile::tempdir().unwrap();
        let (repo, _) = setup(dir.path());
        let holder = dir.path().join("holder");
        fs::create_dir(&holder).unwrap();
        let worktree = linked(&repo, &holder);
        fs::write(worktree.join("notes.txt"), "stuck").unwrap();
        // A folder whose entries cannot be unlinked: what a file another
        // program holds, or a permission, does to a deletion.
        fs::set_permissions(&worktree, fs::Permissions::from_mode(0o555)).unwrap();

        let error = delete_and_forget(&git(), &repo, &worktree, "fatal: refused\n").unwrap_err();
        fs::set_permissions(&worktree, fs::Permissions::from_mode(0o755)).unwrap();

        assert_eq!(error.kind, GitErrorKind::Failed);
        assert!(
            error
                .details
                .is_some_and(|details| details.contains("fatal: refused"))
        );
        assert_eq!(list(&git(), &repo).unwrap().len(), 2);
    }

    #[test]
    fn deserializes_the_starts_from_the_front_end() {
        let start: WorktreeStart = serde_json::from_value(serde_json::json!({
            "kind": "new-branch",
            "branch": "feat/x",
            "commit": SHA,
        }))
        .unwrap();

        assert_eq!(
            start,
            WorktreeStart::NewBranch {
                branch: "feat/x".to_owned(),
                commit: SHA.to_owned(),
            }
        );
    }
}

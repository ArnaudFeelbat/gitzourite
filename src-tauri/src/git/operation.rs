//! The operation a merge, a pull, a cherry-pick or a rebase leaves stopped
//! in progress, read from the state files git keeps for it.

use std::fs;
use std::io;
use std::path::{Path, PathBuf};

use super::error::{GitError, GitErrorKind};
use super::integration;
use super::runner::{Git, Reach};

/// The state files read, in the order `rev-parse --git-path` prints them.
/// Through `--git-path`, a linked worktree's own files are read, not the
/// main repository's.
const STATE_FILES: [&str; 8] = [
    "MERGE_HEAD",
    "SQUASH_MSG",
    "CHERRY_PICK_HEAD",
    "REVERT_HEAD",
    "rebase-merge",
    "rebase-apply",
    "rebase-apply/applying",
    "sequencer/todo",
];

/// What is stopped in progress in a work tree.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum State {
    Idle,
    /// `git merge` stopped before committing: MERGE_HEAD is there.
    Merge,
    /// `git merge --squash` staged its changes and left SQUASH_MSG, which
    /// is not committed yet. It writes no MERGE_HEAD.
    SquashMerge,
    CherryPick,
    Revert,
    Rebase,
    /// `git am`, which keeps its state in `rebase-apply/` as an old-style
    /// rebase does, and writes `rebase-apply/applying` besides. The app
    /// neither starts, continues nor aborts it: it only refuses to start
    /// anything on top of it.
    Am,
}

/// Which state files exist.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
struct Markers {
    merge_head: bool,
    squash_msg: bool,
    cherry_pick_head: bool,
    revert_head: bool,
    rebase_merge: bool,
    rebase_apply: bool,
    am: bool,
    /// What the sequencer still has to do: its todo's first command.
    sequenced: Option<Sequenced>,
}

/// The command a sequencer's todo list holds next.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Sequenced {
    Pick,
    Revert,
}

/// What is stopped in progress in the work tree `dir`.
pub fn state(git: &Git, dir: &Path) -> Result<State, GitError> {
    let paths = git_paths(git, dir, &STATE_FILES)?;
    let [
        merge_head,
        squash_msg,
        cherry_pick_head,
        revert_head,
        rebase_merge,
        rebase_apply,
        applying,
        todo,
    ] = paths.as_slice()
    else {
        return Err(GitError::new(
            GitErrorKind::Failed,
            "git rev-parse printed an unexpected number of paths",
        ));
    };
    let markers = Markers {
        merge_head: merge_head.is_file(),
        squash_msg: squash_msg.is_file(),
        cherry_pick_head: cherry_pick_head.is_file(),
        revert_head: revert_head.is_file(),
        rebase_merge: rebase_merge.is_dir(),
        rebase_apply: rebase_apply.is_dir(),
        am: applying.is_file(),
        sequenced: read_optional(todo)?.as_deref().and_then(parse_todo),
    };
    Ok(detect(&markers))
}

/// Refuses to start a merge, a pull or a cherry-pick on top of another
/// operation, or while files are unmerged without one (a stash that
/// conflicted): what git would then stop on could not be told apart from
/// what was there before.
pub fn require_idle(git: &Git, dir: &Path) -> Result<(), GitError> {
    match state(git, dir)? {
        State::Idle => {}
        State::Am => {
            return Err(GitError::new(
                GitErrorKind::OperationInProgress,
                "git am is in progress",
            ));
        }
        stopped => {
            return Err(GitError::new(
                GitErrorKind::OperationInProgress,
                format!("{stopped:?} is in progress"),
            ));
        }
    }
    if !integration::conflicts(git, dir)?.is_empty() {
        return Err(GitError::new(
            GitErrorKind::UnmergedFiles,
            "unmerged files must be resolved first",
        ));
    }
    Ok(())
}

/// The absolute path of the state file `name`.
pub fn git_path(git: &Git, dir: &Path, name: &str) -> Result<PathBuf, GitError> {
    git_paths(git, dir, &[name])?
        .into_iter()
        .next()
        .ok_or_else(|| GitError::new(GitErrorKind::Failed, "git rev-parse printed no path"))
}

/// Removes the state file `name` if it is there.
pub fn remove_state_file(git: &Git, dir: &Path, name: &str) -> Result<(), GitError> {
    let path = git_path(git, dir, name)?;
    match fs::remove_file(&path) {
        Ok(()) => Ok(()),
        Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(()),
        Err(error) => Err(GitError::new(
            GitErrorKind::Failed,
            format!("{} could not be removed: {error}", path.display()),
        )),
    }
}

/// The precedence when several state files are there: a rebase or `git am`
/// owns whatever else it left (a rebase stopped on a merge writes
/// MERGE_HEAD too), then the HEAD files each stopped command writes, then a
/// sequencer stopped between two commits (a conflict committed by hand),
/// and SQUASH_MSG last, since a stopped merge writes one too.
fn detect(markers: &Markers) -> State {
    if markers.am {
        State::Am
    } else if markers.rebase_merge || markers.rebase_apply {
        State::Rebase
    } else if markers.merge_head {
        State::Merge
    } else if markers.cherry_pick_head {
        State::CherryPick
    } else if markers.revert_head {
        State::Revert
    } else if let Some(sequenced) = markers.sequenced {
        match sequenced {
            Sequenced::Pick => State::CherryPick,
            Sequenced::Revert => State::Revert,
        }
    } else if markers.squash_msg {
        State::SquashMerge
    } else {
        State::Idle
    }
}

/// The first command of a sequencer's todo list (`pick <sha> <subject>`),
/// comments and blank lines skipped. A list with nothing left to do is no
/// operation.
fn parse_todo(todo: &str) -> Option<Sequenced> {
    let command = todo
        .lines()
        .map(str::trim)
        .find(|line| !line.is_empty() && !line.starts_with('#'))?
        .split_whitespace()
        .next()?;
    match command {
        "pick" | "p" => Some(Sequenced::Pick),
        "revert" => Some(Sequenced::Revert),
        _ => None,
    }
}

/// `rev-parse --git-path` for each name, made absolute, one per line. A git
/// directory whose path holds a newline would break the lines up: the
/// count is checked.
fn git_paths(git: &Git, dir: &Path, names: &[&str]) -> Result<Vec<PathBuf>, GitError> {
    let mut args = vec!["rev-parse", "--path-format=absolute"];
    for name in names {
        args.extend(["--git-path", name]);
    }
    let stdout = git.run(dir, args, Reach::Local)?;
    let paths: Vec<PathBuf> = stdout.lines().map(PathBuf::from).collect();
    if paths.len() != names.len() {
        return Err(GitError::new(
            GitErrorKind::Failed,
            "git rev-parse printed an unexpected number of paths",
        ));
    }
    Ok(paths)
}

/// The file's text, `None` when it does not exist.
fn read_optional(path: &Path) -> Result<Option<String>, GitError> {
    match fs::read_to_string(path) {
        Ok(text) => Ok(Some(text)),
        Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(None),
        Err(error) => Err(GitError::new(
            GitErrorKind::Failed,
            format!("{} could not be read: {error}", path.display()),
        )),
    }
}

#[cfg(test)]
mod tests {
    use super::super::testing::{diverge, git_stops, repository};
    use super::*;

    fn git() -> Git {
        Git::locate().unwrap()
    }

    #[test]
    fn reads_nothing_in_progress_without_state_files() {
        assert_eq!(detect(&Markers::default()), State::Idle);
    }

    #[test]
    fn puts_a_rebase_before_the_files_it_leaves_behind() {
        let markers = Markers {
            rebase_merge: true,
            merge_head: true,
            cherry_pick_head: true,
            ..Markers::default()
        };

        assert_eq!(detect(&markers), State::Rebase);
    }

    #[test]
    fn reads_git_am_apart_from_a_rebase() {
        let markers = Markers {
            rebase_apply: true,
            am: true,
            ..Markers::default()
        };
        let rebase = Markers {
            rebase_apply: true,
            ..Markers::default()
        };

        assert_eq!(detect(&markers), State::Am);
        assert_eq!(detect(&rebase), State::Rebase);
    }

    #[test]
    fn puts_a_merge_before_its_squash_message() {
        let merge = Markers {
            merge_head: true,
            squash_msg: true,
            ..Markers::default()
        };
        let squash = Markers {
            squash_msg: true,
            ..Markers::default()
        };

        assert_eq!(detect(&merge), State::Merge);
        assert_eq!(detect(&squash), State::SquashMerge);
    }

    #[test]
    fn reads_a_stopped_sequencer_from_its_head_file_or_its_todo() {
        let picking = Markers {
            cherry_pick_head: true,
            sequenced: Some(Sequenced::Pick),
            ..Markers::default()
        };
        let reverting = Markers {
            revert_head: true,
            ..Markers::default()
        };
        let between = Markers {
            sequenced: Some(Sequenced::Revert),
            squash_msg: true,
            ..Markers::default()
        };

        assert_eq!(detect(&picking), State::CherryPick);
        assert_eq!(detect(&reverting), State::Revert);
        assert_eq!(detect(&between), State::Revert);
    }

    #[test]
    fn reads_the_next_command_of_a_todo_list() {
        assert_eq!(
            parse_todo("pick c7f5140 theirs\npick 577166c g2\n"),
            Some(Sequenced::Pick)
        );
        assert_eq!(
            parse_todo("# comment\n\nrevert 577166c g2\n"),
            Some(Sequenced::Revert)
        );
        assert_eq!(parse_todo(""), None);
    }

    #[test]
    fn reads_an_idle_repository() {
        let dir = tempfile::tempdir().unwrap();
        let repo = repository(dir.path());

        assert_eq!(state(&git(), &repo).unwrap(), State::Idle);
        assert!(require_idle(&git(), &repo).is_ok());
    }

    #[test]
    fn reads_a_stopped_merge_and_refuses_to_start_on_it() {
        let dir = tempfile::tempdir().unwrap();
        let repo = repository(dir.path());
        diverge(&repo, "shared.txt", "ours\n", "theirs\n");
        git_stops(&repo, &["merge", "feature"]);

        let error = require_idle(&git(), &repo).unwrap_err();

        assert_eq!(state(&git(), &repo).unwrap(), State::Merge);
        assert_eq!(error.kind, GitErrorKind::OperationInProgress);
    }

    #[test]
    fn reads_a_stopped_squash_merge() {
        let dir = tempfile::tempdir().unwrap();
        let repo = repository(dir.path());
        diverge(&repo, "shared.txt", "ours\n", "theirs\n");
        git_stops(&repo, &["merge", "--squash", "feature"]);

        assert_eq!(state(&git(), &repo).unwrap(), State::SquashMerge);
    }

    #[test]
    fn refuses_to_start_on_unmerged_files_without_an_operation() {
        let dir = tempfile::tempdir().unwrap();
        let repo = repository(dir.path());
        diverge(&repo, "shared.txt", "ours\n", "theirs\n");
        git_stops(&repo, &["merge", "feature"]);
        // What a conflicted `stash pop` leaves: unmerged files, no merge.
        fs::remove_file(repo.join(".git/MERGE_HEAD")).unwrap();

        let error = require_idle(&git(), &repo).unwrap_err();

        assert_eq!(state(&git(), &repo).unwrap(), State::Idle);
        assert_eq!(error.kind, GitErrorKind::UnmergedFiles);
    }

    #[test]
    fn removes_a_state_file_only_when_it_is_there() {
        let dir = tempfile::tempdir().unwrap();
        let repo = repository(dir.path());
        fs::write(repo.join(".git/SQUASH_MSG"), "x").unwrap();

        remove_state_file(&git(), &repo, "SQUASH_MSG").unwrap();
        remove_state_file(&git(), &repo, "SQUASH_MSG").unwrap();

        assert!(!repo.join(".git/SQUASH_MSG").exists());
    }
}

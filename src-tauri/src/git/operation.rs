//! The operation a merge, a pull, a cherry-pick or a rebase leaves stopped
//! in progress, read from the state files git keeps for it.

use std::ffi::OsStr;
use std::fs;
use std::io;
use std::path::{Path, PathBuf};

use serde::Serialize;

use super::committing;
use super::error::{GitError, GitErrorKind};
use super::integration::{self, NO_EDITOR, Outcome};
use super::runner::{Git, Reach};
use super::status::{self, Conflict};

/// What `merge --squash` leaves for the commit that follows it.
pub const SQUASH_MSG: &str = "SQUASH_MSG";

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

impl State {
    /// The operation as the front end is told of it. `git am` is `None`:
    /// the app can neither continue nor abort it.
    fn operation(self) -> Operation {
        match self {
            Self::Idle | Self::Am => Operation::None,
            Self::Merge => Operation::Merge,
            Self::SquashMerge => Operation::SquashMerge,
            Self::CherryPick => Operation::CherryPick,
            Self::Revert => Operation::Revert,
            Self::Rebase => Operation::Rebase,
        }
    }
}

/// The operation stopped in progress, as the front end is told.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum Operation {
    None,
    Merge,
    SquashMerge,
    CherryPick,
    Rebase,
    Revert,
}

/// The operation stopped in progress and the files it left unmerged, in
/// path order.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OperationStatus {
    pub operation: Operation,
    pub conflicts: Vec<Conflict>,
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
            )
            .with_operation(stopped.operation()));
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

/// What is stopped in progress, and its unmerged files. `git am` is
/// reported as `None`: the app cannot continue or abort it, so it offers
/// nothing for it, while its unmerged files are still listed and nothing
/// can be started on top of it.
pub fn status(git: &Git, dir: &Path) -> Result<OperationStatus, GitError> {
    Ok(OperationStatus {
        operation: state(git, dir)?.operation(),
        conflicts: integration::conflicts(git, dir)?,
    })
}

/// Marks the unmerged `file` resolved by staging it as it is in the work
/// tree, a deletion included.
pub fn mark_resolved(git: &Git, dir: &Path, file: &str) -> Result<(), GitError> {
    let unmerged = integration::conflicts(git, dir)?
        .iter()
        .any(|conflict| conflict.path == file);
    if !unmerged {
        if state(git, dir)? == State::Idle {
            return Err(GitError::new(
                GitErrorKind::NoOperation,
                "no operation is in progress",
            ));
        }
        return Err(GitError::new(
            GitErrorKind::NotFound,
            format!("{file} is not unmerged"),
        ));
    }
    git.run(dir, ["add", "-A", "--", file], Reach::Local)?;
    Ok(())
}

/// Continues the operation stopped in progress once its files are
/// resolved, with no editor: the message git prepared is taken as it is.
/// `Conflicted` when a rebase or a cherry-pick of several commits stops
/// again on the next one.
pub fn continue_operation(git: &Git, dir: &Path) -> Result<Outcome, GitError> {
    // `None` for a squash merge, which git continues with a plain commit.
    let command: Option<[&str; 2]> = match state(git, dir)? {
        State::Idle => return Err(no_operation()),
        State::Am => return Err(am_in_progress()),
        State::Merge => Some(["merge", "--continue"]),
        State::CherryPick => Some(["cherry-pick", "--continue"]),
        State::Revert => Some(["revert", "--continue"]),
        State::Rebase => Some(["rebase", "--continue"]),
        State::SquashMerge => None,
    };
    let status = status::read(git, dir)?;
    if !status.conflicted.is_empty() {
        return Err(GitError::new(
            GitErrorKind::UnmergedFiles,
            "unmerged files must be resolved before continuing",
        ));
    }
    let Some(args) = command else {
        if status.staged.is_empty() {
            return Err(GitError::new(
                GitErrorKind::NothingToCommit,
                "nothing is staged",
            ));
        }
        return commit_squash(git, dir);
    };
    let output = git.output_with_env(dir, args, Reach::Local, NO_EDITOR)?;
    integration::finish(git, dir, &output, &args.join(" "))
}

/// Gives up the operation stopped in progress and puts back the branch,
/// the index and the files it changed as they were before it; local
/// changes it did not touch stay: `merge --abort`, `cherry-pick --abort`
/// and `revert --abort` (back to the HEAD the sequence started from),
/// `rebase --abort` (back to the branch as it was). A squash merge has no
/// `--abort`: `reset --merge` is what `merge --abort` runs, never
/// `--hard`, and SQUASH_MSG is removed after it if it is still there.
pub fn abort_operation(git: &Git, dir: &Path) -> Result<(), GitError> {
    let stopped = state(git, dir)?;
    let args: [&str; 2] = match stopped {
        State::Idle => return Err(no_operation()),
        State::Am => return Err(am_in_progress()),
        State::Merge => ["merge", "--abort"],
        State::CherryPick => ["cherry-pick", "--abort"],
        State::Revert => ["revert", "--abort"],
        State::Rebase => ["rebase", "--abort"],
        State::SquashMerge => ["reset", "--merge"],
    };
    git.run(dir, args, Reach::Local)?;
    if stopped == State::SquashMerge {
        remove_state_file(git, dir, SQUASH_MSG)?;
    }
    Ok(())
}

/// Commits a squash merge with SQUASH_MSG, as the squash wrote it.
/// `whitespace` keeps lines starting with `#`, as `committing::commit`
/// does; git removes SQUASH_MSG once the commit is made.
fn commit_squash(git: &Git, dir: &Path) -> Result<Outcome, GitError> {
    let message = git_path(git, dir, SQUASH_MSG)?;
    let args: [&OsStr; 4] = [
        OsStr::new("commit"),
        OsStr::new("--cleanup=whitespace"),
        OsStr::new("-F"),
        message.as_os_str(),
    ];
    let output = git.output_with_env(dir, args, Reach::Local, NO_EDITOR)?;
    if !output.success {
        return Err(committing::commit_failure(
            git,
            dir,
            &output.stdout,
            &output.stderr,
        ));
    }
    Ok(Outcome::Done {
        head: integration::head_sha(git, dir)?,
    })
}

fn no_operation() -> GitError {
    GitError::new(GitErrorKind::NoOperation, "no operation is in progress")
}

fn am_in_progress() -> GitError {
    GitError::new(
        GitErrorKind::Failed,
        "git am is in progress: continue or abort it with git am in a terminal",
    )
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
    use super::super::testing::{commit_file, diverge, git_in, git_stops, repository, rev_parse};
    use super::*;
    use crate::git::merging;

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
        assert_eq!(error.operation, Some(Operation::Merge));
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

    /// A merge of `feature` stopped on `shared.txt`.
    fn stopped_merge(dir: &Path) -> PathBuf {
        let repo = repository(dir);
        diverge(&repo, "shared.txt", "ours\n", "theirs\n");
        git_stops(&repo, &["merge", "feature"]);
        repo
    }

    /// A revert of `shared.txt`'s first change, stopped on its second.
    fn reverting(dir: &Path) -> PathBuf {
        let repo = repository(dir);
        commit_file(&repo, "shared.txt", "a\n", "a");
        commit_file(&repo, "shared.txt", "b\n", "b");
        git_stops(&repo, &["revert", "--no-edit", "HEAD~1"]);
        repo
    }

    fn reported(repo: &Path) -> Operation {
        status(&git(), repo).unwrap().operation
    }

    /// A folder of its own under `dir`, for one of several repositories.
    fn folder(dir: &Path, name: &str) -> PathBuf {
        let folder = dir.join(name);
        fs::create_dir(&folder).unwrap();
        folder
    }

    #[test]
    fn serializes_an_operation_status_in_camel_and_kebab_case() {
        let status = OperationStatus {
            operation: Operation::SquashMerge,
            conflicts: vec![Conflict {
                path: "a.txt".to_owned(),
                kind: status::ConflictKind::DeletedByThem,
            }],
        };
        let operations = [
            Operation::None,
            Operation::Merge,
            Operation::CherryPick,
            Operation::Rebase,
            Operation::Revert,
        ];

        assert_eq!(
            serde_json::to_value(status).unwrap(),
            serde_json::json!({
                "operation": "squash-merge",
                "conflicts": [{ "path": "a.txt", "kind": "deleted-by-them" }],
            })
        );
        assert_eq!(
            serde_json::to_value(operations).unwrap(),
            serde_json::json!(["none", "merge", "cherry-pick", "rebase", "revert"])
        );
    }

    #[test]
    fn reports_each_operation_stopped_in_progress() {
        let dir = tempfile::tempdir().unwrap();
        let idle = repository(&folder(dir.path(), "idle"));
        let merge = stopped_merge(&folder(dir.path(), "merge"));
        let squash = repository(&folder(dir.path(), "squash"));
        diverge(&squash, "shared.txt", "ours\n", "theirs\n");
        git_stops(&squash, &["merge", "--squash", "feature"]);
        let rebase = repository(&folder(dir.path(), "rebase"));
        diverge(&rebase, "shared.txt", "ours\n", "theirs\n");
        git_stops(&rebase, &["rebase", "feature"]);
        let pick = repository(&folder(dir.path(), "pick"));
        diverge(&pick, "shared.txt", "ours\n", "theirs\n");
        git_stops(&pick, &["cherry-pick", "feature"]);
        let revert = reverting(&folder(dir.path(), "revert"));

        assert_eq!(reported(&idle), Operation::None);
        assert_eq!(reported(&merge), Operation::Merge);
        assert_eq!(reported(&squash), Operation::SquashMerge);
        assert_eq!(reported(&rebase), Operation::Rebase);
        assert_eq!(reported(&pick), Operation::CherryPick);
        assert_eq!(reported(&revert), Operation::Revert);
        let conflicts = status(&git(), &merge).unwrap().conflicts;
        assert_eq!(conflicts.len(), 1);
        assert_eq!(conflicts[0].path, "shared.txt");
    }

    #[test]
    fn reads_a_linked_worktree_apart_from_the_main_one() {
        let dir = tempfile::tempdir().unwrap();
        let repo = repository(dir.path());
        diverge(&repo, "shared.txt", "ours\n", "theirs\n");
        let linked = dir.path().join("linked");
        git_in(
            &repo,
            &[
                "worktree",
                "add",
                "-q",
                "-b",
                "other",
                linked.to_str().unwrap(),
                "main",
            ],
        );
        git_stops(&linked, &["merge", "feature"]);

        assert_eq!(state(&git(), &repo).unwrap(), State::Idle);
        assert_eq!(state(&git(), &linked).unwrap(), State::Merge);
    }

    #[test]
    fn resolves_a_merge_and_continues_it_into_a_commit_of_two_parents() {
        let dir = tempfile::tempdir().unwrap();
        let repo = stopped_merge(dir.path());

        let unresolved = continue_operation(&git(), &repo).unwrap_err();
        fs::write(repo.join("shared.txt"), "both\n").unwrap();
        mark_resolved(&git(), &repo, "shared.txt").unwrap();
        let outcome = continue_operation(&git(), &repo).unwrap();

        assert_eq!(unresolved.kind, GitErrorKind::UnmergedFiles);
        assert_eq!(
            outcome,
            Outcome::Done {
                head: rev_parse(&repo, "HEAD")
            }
        );
        let parents = git_in(&repo, &["log", "-1", "--format=%P"]);
        assert_eq!(parents.split_whitespace().count(), 2);
        assert_eq!(state(&git(), &repo).unwrap(), State::Idle);
    }

    #[test]
    fn marks_a_deleted_file_resolved() {
        let dir = tempfile::tempdir().unwrap();
        let repo = repository(dir.path());
        git_in(&repo, &["switch", "-q", "-c", "feature"]);
        git_in(&repo, &["rm", "-q", "shared.txt"]);
        git_in(&repo, &["commit", "-q", "-m", "delete"]);
        git_in(&repo, &["switch", "-q", "main"]);
        commit_file(&repo, "shared.txt", "ours\n", "ours");
        git_stops(&repo, &["merge", "feature"]);
        fs::remove_file(repo.join("shared.txt")).unwrap();

        mark_resolved(&git(), &repo, "shared.txt").unwrap();

        assert!(status(&git(), &repo).unwrap().conflicts.is_empty());
        let staged = status::read(&git(), &repo).unwrap().staged;
        assert_eq!(staged[0].status, status::ChangeStatus::Deleted);
    }

    #[test]
    fn aborts_a_merge_back_to_where_it_started() {
        let dir = tempfile::tempdir().unwrap();
        let repo = repository(dir.path());
        diverge(&repo, "shared.txt", "ours\n", "theirs\n");
        let before = rev_parse(&repo, "HEAD");
        git_stops(&repo, &["merge", "feature"]);

        abort_operation(&git(), &repo).unwrap();

        assert_eq!(rev_parse(&repo, "HEAD"), before);
        assert_eq!(state(&git(), &repo).unwrap(), State::Idle);
        assert_eq!(
            fs::read_to_string(repo.join("shared.txt")).unwrap(),
            "ours\n"
        );
    }

    #[test]
    fn continues_a_squash_with_the_message_given() {
        let dir = tempfile::tempdir().unwrap();
        let repo = repository(dir.path());
        diverge(&repo, "shared.txt", "ours\n", "theirs\n");
        let before = rev_parse(&repo, "HEAD");
        let source = merging::MergeSource::Local {
            name: "feature".to_owned(),
        };
        let mode = merging::MergeMode::Squash {
            message: committing::CommitMessage {
                summary: "Squash feature".to_owned(),
                description: Some("# Kept\n\nBody.".to_owned()),
            },
        };
        merging::merge(&git(), &repo, &source, &mode).unwrap();
        fs::write(repo.join("shared.txt"), "both\n").unwrap();
        mark_resolved(&git(), &repo, "shared.txt").unwrap();

        let outcome = continue_operation(&git(), &repo).unwrap();

        assert!(matches!(outcome, Outcome::Done { .. }));
        assert_eq!(rev_parse(&repo, "HEAD~1"), before);
        assert_eq!(
            git_in(&repo, &["log", "-1", "--format=%B"]).trim_end(),
            "Squash feature\n\n# Kept\n\nBody."
        );
        assert_eq!(state(&git(), &repo).unwrap(), State::Idle);
    }

    #[test]
    fn aborts_a_squash_merge_and_forgets_its_message() {
        let dir = tempfile::tempdir().unwrap();
        let repo = repository(dir.path());
        diverge(&repo, "shared.txt", "ours\n", "theirs\n");
        let before = rev_parse(&repo, "HEAD");
        git_stops(&repo, &["merge", "--squash", "feature"]);

        abort_operation(&git(), &repo).unwrap();

        assert_eq!(rev_parse(&repo, "HEAD"), before);
        assert_eq!(state(&git(), &repo).unwrap(), State::Idle);
        assert!(!repo.join(".git/SQUASH_MSG").exists());
        assert!(status::read(&git(), &repo).unwrap().staged.is_empty());
    }

    #[test]
    fn continues_and_aborts_a_revert() {
        let dir = tempfile::tempdir().unwrap();
        let continued = reverting(&folder(dir.path(), "continued"));
        let aborted = reverting(&folder(dir.path(), "aborted"));
        let before = rev_parse(&aborted, "HEAD");
        fs::write(continued.join("shared.txt"), "base\n").unwrap();
        mark_resolved(&git(), &continued, "shared.txt").unwrap();

        let outcome = continue_operation(&git(), &continued).unwrap();
        abort_operation(&git(), &aborted).unwrap();

        assert!(matches!(outcome, Outcome::Done { .. }));
        assert!(git_in(&continued, &["log", "-1", "--format=%s"]).starts_with("Revert \"a\""));
        assert_eq!(rev_parse(&aborted, "HEAD"), before);
        assert_eq!(state(&git(), &aborted).unwrap(), State::Idle);
    }

    #[test]
    fn refuses_to_resolve_a_file_that_is_not_unmerged() {
        let dir = tempfile::tempdir().unwrap();
        let idle = repository(&folder(dir.path(), "idle"));
        let merge = stopped_merge(&folder(dir.path(), "merge"));

        let nothing = mark_resolved(&git(), &idle, "shared.txt").unwrap_err();
        let other = mark_resolved(&git(), &merge, "other.txt").unwrap_err();

        assert_eq!(nothing.kind, GitErrorKind::NoOperation);
        assert_eq!(other.kind, GitErrorKind::NotFound);
    }

    #[test]
    fn refuses_to_continue_or_abort_when_nothing_is_in_progress() {
        let dir = tempfile::tempdir().unwrap();
        let repo = repository(dir.path());

        let continued = continue_operation(&git(), &repo).unwrap_err();
        let aborted = abort_operation(&git(), &repo).unwrap_err();

        assert_eq!(continued.kind, GitErrorKind::NoOperation);
        assert_eq!(aborted.kind, GitErrorKind::NoOperation);
    }

    #[test]
    fn neither_continues_nor_aborts_git_am() {
        let dir = tempfile::tempdir().unwrap();
        let repo = repository(dir.path());
        fs::create_dir_all(repo.join(".git/rebase-apply")).unwrap();
        fs::write(repo.join(".git/rebase-apply/applying"), "").unwrap();

        let started = require_idle(&git(), &repo).unwrap_err();
        let continued = continue_operation(&git(), &repo).unwrap_err();

        assert_eq!(reported(&repo), Operation::None);
        assert_eq!(started.kind, GitErrorKind::OperationInProgress);
        assert_eq!(continued.kind, GitErrorKind::Failed);
    }
}

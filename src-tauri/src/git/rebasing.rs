//! Dropping a commit of the branch checked out, or moving it one older,
//! with a real rebase: unlike a reword, both change the trees of the
//! commits after it, so git has to merge them again and may stop on
//! conflicts, which are then continued or aborted as any rebase
//! (`operation.rs`). The commits that may be rewritten are the ones a
//! reword accepts (`rewriting.rs`), and the work tree must be clean.

use std::fs;
use std::path::{Path, PathBuf};
use std::process;
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{SystemTime, UNIX_EPOCH};

use super::commit;
use super::error::{GitError, GitErrorKind};
use super::integration::{self, Outcome};
use super::operation::{self, State};
use super::rewriting;
use super::runner::{Git, GitOutput, Reach};

/// What every rebase here is given, whatever the user's configuration
/// says: a commit that becomes empty is kept, so only the commit asked for
/// leaves or moves (with `-i`, git would stop on it, with nothing to
/// resolve); no stash is made, the work tree being clean already; and no
/// other branch is moved along (`rebase.updateRefs`), as a reword moves
/// only the branch checked out.
const REBASE_OPTIONS: &[&str] = &["--empty=keep", "--no-autostash", "--no-update-refs"];

/// Copies the todo the app wrote over the one git prepared. An absolute
/// path, so no `PATH` lookup decides what runs.
const COPY: &str = "/bin/cp";

/// The name of the todo file in the scratch folder.
const TODO_FILE: &str = "git-rebase-todo";

/// The prefix of a scratch folder's name, in the system's temporary folder.
const SCRATCH_PREFIX: &str = "gitzourite-rebase";

/// Drops the commit `text` (a full id or a unique prefix) from `branch`,
/// which must be the branch checked out: the commits after it are rebased
/// onto its parent (`rebase --onto <parent> <commit>`), HEAD's commit
/// included, which then just moves the branch back by one.
pub fn drop_commit(git: &Git, dir: &Path, branch: &str, text: &str) -> Result<Outcome, GitError> {
    rewriting::require_checked_out(git, dir, branch)?;
    let sha = commit::resolve(git, dir, text)?;
    rewriting::rewritable_line(git, dir, &sha)?;
    let Some(parent) = commit::first_parent(git, dir, &sha)? else {
        return Err(root_commit(format!("{sha} is the root commit")));
    };
    require_ready(git, dir)?;
    let mut args = vec!["rebase", "--merge"];
    args.extend(REBASE_OPTIONS);
    args.extend(["--onto", parent.as_str(), sha.as_str()]);
    let output = git.output_with_env(dir, args, Reach::Local, integration::NO_EDITOR)?;
    finish(git, dir, &output, "rebase --onto")
}

/// Moves the commit `text` of `branch`, the branch checked out, one older:
/// it swaps places with its parent, which must be neither a merge nor the
/// root commit.
pub fn move_down(git: &Git, dir: &Path, branch: &str, text: &str) -> Result<Outcome, GitError> {
    move_down_from(git, dir, branch, text, &std::env::temp_dir())
}

/// `move_down`, its scratch folder made in `temp_root`.
///
/// A reorder needs `git rebase -i`, and git takes the todo list only from
/// its sequence editor: it writes its own list, then runs the editor on
/// it. There is no option to hand it a list, and writing
/// `.git/rebase-merge/git-rebase-todo` beforehand is not possible, since
/// git refuses to start while that folder exists. So the app writes the
/// list in a fresh scratch folder, and the sequence editor is `cp` copying
/// it over git's. Git runs that value through a shell: it holds only
/// `/bin/cp` and the scratch file's path, single-quoted, never anything
/// from the UI or the repository, and the list holds only `pick <full
/// sha>` lines.
fn move_down_from(
    git: &Git,
    dir: &Path,
    branch: &str,
    text: &str,
    temp_root: &Path,
) -> Result<Outcome, GitError> {
    rewriting::require_checked_out(git, dir, branch)?;
    let sha = commit::resolve(git, dir, text)?;
    let line = rewriting::rewritable_line(git, dir, &sha)?;
    let Some(parent) = commit::first_parent(git, dir, &sha)? else {
        return Err(root_commit(format!("{sha} is the root commit")));
    };
    let base = match commit::parents(git, dir, &parent)?.as_slice() {
        [] => {
            return Err(root_commit(format!(
                "{sha} sits on the root commit: nothing is below it"
            )));
        }
        [base] => base.clone(),
        _ => {
            return Err(GitError::new(
                GitErrorKind::MergeInRange,
                format!("{sha} sits on the merge commit {parent}"),
            ));
        }
    };
    require_ready(git, dir)?;
    let scratch = Scratch::create(temp_root)?;
    let todo = scratch.write(TODO_FILE, &moved_down_todo(&line, &parent))?;
    let editor = format!("{COPY} {}", single_quoted(&todo)?);
    let mut args = vec!["rebase", "--interactive"];
    args.extend(REBASE_OPTIONS);
    args.extend(["--no-autosquash", "--no-rebase-merges", base.as_str()]);
    let output = git.output_with_env(
        dir,
        args,
        Reach::Local,
        &[("GIT_EDITOR", "true"), ("GIT_SEQUENCE_EDITOR", &editor)],
    )?;
    // Git copied the list into its own state before replaying anything: a
    // rebase stopped on conflicts no longer needs it.
    drop(scratch);
    finish(git, dir, &output, "rebase --interactive")
}

/// Refuses changes to tracked files, which a rebase would refuse or carry
/// through its conflicts, and a committer git does not know, which would
/// stop the rebase on its first commit.
fn require_ready(git: &Git, dir: &Path) -> Result<(), GitError> {
    let changed = git.run(
        dir,
        [
            "status",
            "--porcelain=v2",
            "-z",
            "--untracked-files=no",
            "--ignore-submodules=none",
        ],
        Reach::Local,
    )?;
    if !changed.is_empty() {
        return Err(GitError::new(
            GitErrorKind::DirtyWorkingTree,
            "tracked files have changes: commit them before rewriting the history",
        ));
    }
    rewriting::committer_ident(git, dir)?;
    Ok(())
}

/// `Done` with HEAD when the rebase went through, `Conflicted` when it
/// stopped on conflicts; it then stays in progress for the person to
/// resolve. A rebase stopped on anything else (an untracked file in the
/// way, a hook) is aborted, the branch put back as it was, and its error
/// answered.
fn finish(git: &Git, dir: &Path, output: &GitOutput, attempted: &str) -> Result<Outcome, GitError> {
    if output.success {
        return Ok(Outcome::Done {
            head: integration::head_sha(git, dir)?,
        });
    }
    let conflicts = integration::conflicts(git, dir)?;
    if !conflicts.is_empty() {
        return Ok(Outcome::Conflicted { conflicts });
    }
    let error = integration::failure(git, dir, output, attempted);
    if operation::state(git, dir)? == State::Rebase {
        git.run(dir, ["rebase", "--abort"], Reach::Local)?;
    }
    Err(error)
}

fn root_commit(message: String) -> GitError {
    GitError::new(GitErrorKind::RootCommit, message)
}

/// The todo list that replays `line` (HEAD first, down to the commit to
/// move) and `parent`, the commit below it, oldest first, with the two
/// swapped: the commit, its parent, then the rest as they were.
fn moved_down_todo(line: &[String], parent: &str) -> String {
    let mut order = line.iter().rev().map(String::as_str);
    let moved = order.next();
    moved
        .into_iter()
        .chain([parent])
        .chain(order)
        .map(|sha| format!("pick {sha}\n"))
        .collect()
}

/// `path` single-quoted for the shell that runs git's editor, a quote in
/// it closed, escaped and reopened. A path that is not UTF-8 is refused
/// rather than guessed.
fn single_quoted(path: &Path) -> Result<String, GitError> {
    let text = path.to_str().ok_or_else(|| {
        GitError::new(
            GitErrorKind::Failed,
            "the temporary folder's path is not UTF-8",
        )
    })?;
    Ok(format!("'{}'", text.replace('\'', r"'\''")))
}

/// A folder of the app's own, removed with everything in it when dropped.
struct Scratch {
    path: PathBuf,
}

impl Scratch {
    /// A new folder in `root`, named after the process, the time and a
    /// counter: `create_dir` fails rather than reuse one that exists.
    fn create(root: &Path) -> Result<Self, GitError> {
        static COUNTER: AtomicU64 = AtomicU64::new(0);
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map_or(0, |elapsed| elapsed.as_nanos());
        let count = COUNTER.fetch_add(1, Ordering::Relaxed);
        let path = root.join(format!(
            "{SCRATCH_PREFIX}-{}-{nanos}-{count}",
            process::id()
        ));
        fs::create_dir(&path).map_err(|error| scratch_failed(&path, &error))?;
        Ok(Self { path })
    }

    /// Writes `contents` to the file `name` in the folder; answers its path.
    fn write(&self, name: &str, contents: &str) -> Result<PathBuf, GitError> {
        let path = self.path.join(name);
        fs::write(&path, contents).map_err(|error| scratch_failed(&path, &error))?;
        Ok(path)
    }
}

impl Drop for Scratch {
    fn drop(&mut self) {
        // Nothing can be answered from here: a folder left behind holds
        // only commit ids, in the system's temporary folder, which macOS
        // clears, and failing the rebase over it would say it did not run.
        let _ = fs::remove_dir_all(&self.path);
    }
}

fn scratch_failed(path: &Path, error: &std::io::Error) -> GitError {
    GitError::new(
        GitErrorKind::Failed,
        format!("{} could not be written: {error}", path.display()),
    )
}

#[cfg(test)]
mod tests {
    use std::fs;
    use std::path::{Path, PathBuf};

    use super::super::testing::{commit_file, git_in, repository, rev_parse};
    use super::*;

    fn git() -> Git {
        Git::locate().unwrap()
    }

    /// The subjects of HEAD's commits, newest first.
    fn subjects(repo: &Path) -> Vec<String> {
        git_in(repo, &["log", "--format=%s"])
            .lines()
            .map(str::to_owned)
            .collect()
    }

    fn state(repo: &Path) -> State {
        operation::state(&git(), repo).unwrap()
    }

    /// `main` with `base`, then `one`, `two` and `three`, each adding its
    /// own file; answers the shas of `one`, `two` and `three`.
    fn three_commits(dir: &Path) -> (PathBuf, [String; 3]) {
        let repo = repository(dir);
        let mut shas = Vec::new();
        for name in ["one", "two", "three"] {
            commit_file(&repo, &format!("{name}.txt"), &format!("{name}\n"), name);
            shas.push(rev_parse(&repo, "HEAD"));
        }
        let [one, two, three] = <[String; 3]>::try_from(shas).unwrap();
        (repo, [one, two, three])
    }

    /// `main` with `base`, then `one` and `two` writing `shared.txt` in
    /// turn: dropping or moving `two` below `one` conflicts.
    fn dependent_commits(dir: &Path) -> (PathBuf, String, String) {
        let repo = repository(dir);
        commit_file(&repo, "shared.txt", "one\n", "one");
        let one = rev_parse(&repo, "HEAD");
        commit_file(&repo, "shared.txt", "two\n", "two");
        let two = rev_parse(&repo, "HEAD");
        (repo, one, two)
    }

    fn is_empty(folder: &Path) -> bool {
        fs::read_dir(folder).unwrap().next().is_none()
    }

    #[test]
    fn drops_a_commit_in_the_middle() {
        let dir = tempfile::tempdir().unwrap();
        let (repo, [_, two, _]) = three_commits(dir.path());

        let outcome = drop_commit(&git(), &repo, "main", &two[..7]).unwrap();

        assert_eq!(
            outcome,
            Outcome::Done {
                head: rev_parse(&repo, "HEAD")
            }
        );
        assert_eq!(subjects(&repo), ["three", "one", "base"]);
        assert!(!repo.join("two.txt").exists());
        assert!(repo.join("three.txt").exists());
        assert_eq!(
            git_in(&repo, &["symbolic-ref", "--short", "HEAD"]),
            "main\n"
        );
    }

    #[test]
    fn drops_head_s_commit_and_keeps_untracked_files() {
        let dir = tempfile::tempdir().unwrap();
        let (repo, [_, two, three]) = three_commits(dir.path());
        fs::write(repo.join("notes.txt"), "mine\n").unwrap();

        let outcome = drop_commit(&git(), &repo, "main", &three).unwrap();

        assert_eq!(outcome, Outcome::Done { head: two.clone() });
        assert_eq!(rev_parse(&repo, "main"), two);
        assert!(!repo.join("three.txt").exists());
        assert_eq!(
            fs::read_to_string(repo.join("notes.txt")).unwrap(),
            "mine\n"
        );
    }

    #[test]
    fn refuses_to_drop_the_root_commit() {
        let dir = tempfile::tempdir().unwrap();
        let (repo, _) = three_commits(dir.path());
        let root = rev_parse(&repo, "HEAD~3");
        let before = rev_parse(&repo, "HEAD");

        let refused = drop_commit(&git(), &repo, "main", &root).unwrap_err();

        assert_eq!(refused.kind, GitErrorKind::RootCommit);
        assert_eq!(rev_parse(&repo, "HEAD"), before);
    }

    #[test]
    fn stops_a_drop_on_conflicts_which_an_abort_puts_back() {
        let dir = tempfile::tempdir().unwrap();
        let (repo, one, _) = dependent_commits(dir.path());
        let before = rev_parse(&repo, "HEAD");

        let outcome = drop_commit(&git(), &repo, "main", &one).unwrap();

        let Outcome::Conflicted { conflicts } = outcome else {
            panic!("the drop did not stop: {outcome:?}");
        };
        assert_eq!(conflicts.len(), 1);
        assert_eq!(state(&repo), State::Rebase);
        operation::abort_operation(&git(), &repo).unwrap();
        assert_eq!(state(&repo), State::Idle);
        assert_eq!(rev_parse(&repo, "HEAD"), before);
        assert_eq!(
            git_in(&repo, &["symbolic-ref", "--short", "HEAD"]),
            "main\n"
        );
        assert_eq!(
            fs::read_to_string(repo.join("shared.txt")).unwrap(),
            "two\n"
        );
    }

    #[test]
    fn moves_a_commit_below_its_parent() {
        let dir = tempfile::tempdir().unwrap();
        let (repo, [_, two, three]) = three_commits(dir.path());
        let tree = rev_parse(&repo, "HEAD^{tree}");
        let scratch = tempfile::tempdir().unwrap();

        let moved = move_down_from(&git(), &repo, "main", &two, scratch.path()).unwrap();

        assert_eq!(
            moved,
            Outcome::Done {
                head: rev_parse(&repo, "HEAD")
            }
        );
        assert_eq!(subjects(&repo), ["three", "one", "two", "base"]);
        assert_eq!(rev_parse(&repo, "HEAD^{tree}"), tree);
        assert!(is_empty(scratch.path()));

        move_down_from(
            &git(),
            &repo,
            "main",
            &rev_parse(&repo, "HEAD"),
            scratch.path(),
        )
        .unwrap();

        assert_eq!(subjects(&repo), ["one", "three", "two", "base"]);
        assert_ne!(rev_parse(&repo, "HEAD"), three);
        assert_eq!(state(&repo), State::Idle);
        assert!(is_empty(scratch.path()));
    }

    #[test]
    fn stops_a_move_on_conflicts_and_continues_once_they_are_resolved() {
        let dir = tempfile::tempdir().unwrap();
        let (repo, _, two) = dependent_commits(dir.path());
        let scratch = tempfile::tempdir().unwrap();

        let stopped = move_down_from(&git(), &repo, "main", &two, scratch.path()).unwrap();

        assert!(matches!(stopped, Outcome::Conflicted { .. }));
        assert_eq!(state(&repo), State::Rebase);
        assert!(is_empty(scratch.path()));
        // `two` first, then `one` on top of it, each conflicting in turn.
        let mut outcome = stopped;
        for content in ["two\n", "one\n"] {
            assert!(matches!(outcome, Outcome::Conflicted { .. }));
            fs::write(repo.join("shared.txt"), content).unwrap();
            operation::mark_resolved(&git(), &repo, "shared.txt").unwrap();
            outcome = operation::continue_operation(&git(), &repo).unwrap();
        }
        assert_eq!(
            outcome,
            Outcome::Done {
                head: rev_parse(&repo, "HEAD")
            }
        );
        assert_eq!(subjects(&repo), ["one", "two", "base"]);
        assert_eq!(
            git_in(&repo, &["symbolic-ref", "--short", "HEAD"]),
            "main\n"
        );
    }

    #[test]
    fn refuses_tracked_changes_staged_or_not() {
        let dir = tempfile::tempdir().unwrap();
        let (repo, [one, two, _]) = three_commits(dir.path());
        let before = rev_parse(&repo, "HEAD");

        fs::write(repo.join("one.txt"), "changed\n").unwrap();
        let unstaged = drop_commit(&git(), &repo, "main", &two).unwrap_err();
        git_in(&repo, &["add", "--", "one.txt"]);
        let staged = move_down(&git(), &repo, "main", &two).unwrap_err();

        assert_eq!(unstaged.kind, GitErrorKind::DirtyWorkingTree);
        assert_eq!(staged.kind, GitErrorKind::DirtyWorkingTree);
        assert_eq!(rev_parse(&repo, "HEAD"), before);
        assert_eq!(rev_parse(&repo, "HEAD~2"), one);
    }

    #[test]
    fn refuses_a_move_off_the_root_or_onto_a_merge() {
        let dir = tempfile::tempdir().unwrap();
        let repo = repository(dir.path());
        let root = rev_parse(&repo, "HEAD");
        commit_file(&repo, "on-root.txt", "x\n", "on root");
        let on_root = rev_parse(&repo, "HEAD");
        git_in(&repo, &["switch", "-q", "-c", "feature"]);
        commit_file(&repo, "feature.txt", "feature\n", "feature");
        git_in(&repo, &["switch", "-q", "main"]);
        git_in(&repo, &["merge", "-q", "--no-ff", "--no-edit", "feature"]);
        commit_file(&repo, "after.txt", "after\n", "after");

        let the_root = move_down(&git(), &repo, "main", &root).unwrap_err();
        let above_root = move_down(&git(), &repo, "main", &on_root).unwrap_err();
        let onto_merge = move_down(&git(), &repo, "main", &rev_parse(&repo, "HEAD")).unwrap_err();

        assert_eq!(the_root.kind, GitErrorKind::MergeInRange);
        assert_eq!(above_root.kind, GitErrorKind::MergeInRange);
        assert_eq!(onto_merge.kind, GitErrorKind::MergeInRange);

        let linear = tempfile::tempdir().unwrap();
        let (repo, [one, _, _]) = three_commits(linear.path());
        let base = rev_parse(&repo, "HEAD~3");
        assert_eq!(
            move_down(&git(), &repo, "main", &base).unwrap_err().kind,
            GitErrorKind::RootCommit
        );
        assert_eq!(
            move_down(&git(), &repo, "main", &one).unwrap_err().kind,
            GitErrorKind::RootCommit
        );
    }

    #[test]
    fn refuses_a_branch_no_longer_checked_out_and_a_detached_head() {
        let dir = tempfile::tempdir().unwrap();
        let (repo, [_, two, _]) = three_commits(dir.path());

        let moved = drop_commit(&git(), &repo, "other", &two).unwrap_err();
        git_in(&repo, &["switch", "-q", "--detach", "HEAD"]);
        let detached = move_down(&git(), &repo, "main", &two).unwrap_err();

        assert_eq!(moved.kind, GitErrorKind::HeadMoved);
        assert_eq!(detached.kind, GitErrorKind::HeadMoved);
    }

    #[test]
    fn aborts_a_rebase_an_untracked_file_stops_and_answers_why() {
        let dir = tempfile::tempdir().unwrap();
        let repo = repository(dir.path());
        commit_file(&repo, "kept.txt", "kept\n", "kept");
        git_in(&repo, &["rm", "-q", "--", "kept.txt"]);
        git_in(&repo, &["commit", "-q", "-m", "remove kept"]);
        let removal = rev_parse(&repo, "HEAD");
        commit_file(&repo, "later.txt", "later\n", "later");
        let before = rev_parse(&repo, "HEAD");
        fs::write(repo.join("kept.txt"), "untracked now\n").unwrap();

        let refused = drop_commit(&git(), &repo, "main", &removal).unwrap_err();

        assert_eq!(refused.kind, GitErrorKind::WouldOverwrite);
        assert_eq!(state(&repo), State::Idle);
        assert_eq!(rev_parse(&repo, "HEAD"), before);
        assert_eq!(
            fs::read_to_string(repo.join("kept.txt")).unwrap(),
            "untracked now\n"
        );
    }

    #[test]
    fn writes_the_todo_with_the_commit_and_its_parent_swapped() {
        let line = ["d", "c", "b"].map(str::to_owned);

        assert_eq!(
            moved_down_todo(&line, "a"),
            "pick b\npick a\npick c\npick d\n"
        );
        assert_eq!(moved_down_todo(&line[2..], "a"), "pick b\npick a\n");
    }

    #[test]
    fn quotes_a_path_for_the_shell() {
        assert_eq!(
            single_quoted(Path::new("/tmp/it's here")).unwrap(),
            r"'/tmp/it'\''s here'"
        );
    }
}

//! The stash: work put aside with `git stash`, listed, applied, popped and
//! dropped. The UI names a stash by its commit's id, never by its place
//! (`stash@{n}`), which shifts each time a stash is pushed or dropped: an id
//! read in the UI still names the same stash when the user acts on it, and
//! one no longer in the stash is `NotFound` rather than its neighbour.

use std::path::Path;

use serde::Serialize;

use super::changes::{self, ChangedFile};
use super::commit;
use super::diff::{self, DiffTarget, FileDiff};
use super::error::{GitError, GitErrorKind, classify_stderr};
use super::integration;
use super::operation;
use super::runner::{Git, GitOutput, Reach};
use super::status::Conflict;

/// The ref whose reflog is the stash, newest first.
const STASH_REF: &str = "refs/stash";

/// Per stash: its id, its parents, its committer date and the reflog's
/// message, each ending with a NUL (`-z` ends the record with one too, which
/// splits the same way). No field can hold a NUL.
const LIST_FORMAT: &str = "--format=%H%x00%P%x00%ct%x00%gs";
const LIST_FIELDS: usize = 4;

// Matched, lowercased, against git's stderr under `LC_ALL=C`: an untracked
// file of the stash is in the way of one in the work tree, so the apply
// stopped there: `x already exists, no checkout` then this.
const UNTRACKED_IN_THE_WAY: &[&str] = &["could not restore untracked files"];

/// A stash entry, as the sidebar and the graph list it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Stash {
    /// Its place now: `stash@{index}`. Only for display; acting on a stash
    /// names it by `sha`.
    pub index: usize,
    /// The stash commit's full id.
    pub sha: String,
    /// The commit the work was stashed on: the stash commit's first parent.
    pub base: String,
    /// What git wrote: `WIP on main: 1a2b3c4 subject`, or `On main: text`.
    pub message: String,
    /// When it was stashed, in Unix seconds.
    pub date: i64,
}

/// A stash commit with every parent: the base first, then the commit
/// holding the index, then, when untracked files were stashed, the root
/// commit holding them.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Entry {
    pub sha: String,
    pub parents: Vec<String>,
    date: i64,
    message: String,
}

impl Entry {
    /// The commits git made to keep the index and the untracked files:
    /// every parent but the base. Nobody but the stash reaches them.
    pub fn internal(&self) -> &[String] {
        self.parents.get(1..).unwrap_or_default()
    }

    fn base(&self) -> Result<&str, GitError> {
        self.parents
            .first()
            .map(String::as_str)
            .ok_or_else(|| malformed("a stash has no base commit"))
    }

    /// The root commit holding the untracked files, when some were stashed.
    fn untracked(&self) -> Option<&str> {
        self.parents.get(2).map(String::as_str)
    }
}

/// How an apply or a pop ended, when it did not fail.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(tag = "kind", rename_all = "kebab-case")]
pub enum Applied {
    /// The work is back in the work tree; a pop dropped the stash.
    Applied,
    /// It stopped on conflicts, listed in path order, with no operation in
    /// progress: they are resolved by hand. A pop kept the stash.
    Conflicted { conflicts: Vec<Conflict> },
}

/// The stashes, newest first.
pub fn list(git: &Git, dir: &Path) -> Result<Vec<Stash>, GitError> {
    entries(git, dir)?
        .into_iter()
        .enumerate()
        .map(|(index, entry)| {
            Ok(Stash {
                index,
                base: entry.base()?.to_owned(),
                sha: entry.sha,
                message: entry.message,
                date: entry.date,
            })
        })
        .collect()
}

/// The stash commits with all their parents, newest first; none when
/// nothing was ever stashed (there is no `refs/stash` then).
pub fn entries(git: &Git, dir: &Path) -> Result<Vec<Entry>, GitError> {
    if commit::verify(git, dir, STASH_REF)?.is_none() {
        return Ok(Vec::new());
    }
    // The reflog of refs/stash is the stash, as `git stash list` reads it.
    parse_entries(&commit::log(
        git,
        dir,
        &["--walk-reflogs", LIST_FORMAT, STASH_REF, "--"],
    )?)
}

fn parse_entries(stdout: &str) -> Result<Vec<Entry>, GitError> {
    let fields: Vec<&str> = stdout.split_terminator('\0').collect();
    let (records, rest) = fields.as_chunks::<LIST_FIELDS>();
    if !rest.is_empty() {
        return Err(malformed("a stash entry is cut short"));
    }
    records
        .iter()
        .map(|&[sha, parents, date, message]| {
            Ok(Entry {
                sha: sha.to_owned(),
                parents: parents.split_whitespace().map(str::to_owned).collect(),
                date: date
                    .parse()
                    .map_err(|_| malformed(&format!("{date} is not a unix date")))?,
                message: message.to_owned(),
            })
        })
        .collect()
}

/// Stashes every change, staged, unstaged and untracked, with git's own
/// message (`WIP on <branch>: …`). Ignored files stay. `NothingToStash`
/// when there was nothing to put aside: git then says so and succeeds.
/// Every stash command runs with git's own pathspec magic, which it needs
/// (see `Git::output_with_magic`); none is given a path.
pub fn push(git: &Git, dir: &Path) -> Result<(), GitError> {
    integration::head_sha(git, dir)?;
    operation::require_idle(git, dir)?;
    let before = commit::verify(git, dir, STASH_REF)?;
    let output =
        git.output_with_magic(dir, ["stash", "push", "--include-untracked"], Reach::Local)?;
    if !output.success {
        return Err(failure(&output, "stash push"));
    }
    if commit::verify(git, dir, STASH_REF)? == before {
        return Err(GitError::new(
            GitErrorKind::NothingToStash,
            "the working copy has no change to stash",
        ));
    }
    Ok(())
}

/// Applies the stash `sha` on the work tree and keeps it.
pub fn apply(git: &Git, dir: &Path, sha: &str) -> Result<Applied, GitError> {
    let entry = find(git, dir, sha)?;
    operation::require_idle(git, dir)?;
    apply_entry(git, dir, &entry)
}

/// Applies the stash `sha`, or the newest one when `None`, then drops it,
/// as `git stash pop` does; one that conflicts is kept.
pub fn pop(git: &Git, dir: &Path, sha: Option<&str>) -> Result<Applied, GitError> {
    let entry = match sha {
        Some(sha) => find(git, dir, sha)?,
        None => entries(git, dir)?
            .into_iter()
            .next()
            .ok_or_else(|| GitError::new(GitErrorKind::NotFound, "there is no stash"))?,
    };
    operation::require_idle(git, dir)?;
    let applied = apply_entry(git, dir, &entry)?;
    if applied == Applied::Applied {
        drop(git, dir, &entry.sha)?;
    }
    Ok(applied)
}

/// Deletes the stash `sha`. Its place is read just before: the one place
/// git deletes by.
pub fn drop(git: &Git, dir: &Path, sha: &str) -> Result<(), GitError> {
    let index = entries(git, dir)?
        .iter()
        .position(|entry| entry.sha == sha)
        .ok_or_else(|| gone(sha))?;
    let output = git.output_with_magic(dir, ["stash", "drop", &place(index)], Reach::Local)?;
    if output.success {
        return Ok(());
    }
    Err(
        GitError::new(classify_stderr(&output.stderr), "git stash drop failed")
            .with_details(output.stderr),
    )
}

/// The files the stash `sha` holds, by path: the changes to tracked files
/// against its base, and the untracked files it took, as added.
pub fn files(git: &Git, dir: &Path, sha: &str) -> Result<Vec<ChangedFile>, GitError> {
    let entry = find(git, dir, sha)?;
    let mut files = changes::read(git, dir, &entry.sha, Some(entry.base()?))?;
    if let Some(untracked) = entry.untracked() {
        // A root commit: each of its files reads as added.
        files.extend(changes::read(git, dir, untracked, None)?);
    }
    files.sort_by(|left, right| left.path.cmp(&right.path));
    Ok(files)
}

/// The diff of one file of the stash `sha`: an untracked file against
/// nothing, a tracked one against the stash's base.
pub fn file_diff(
    git: &Git,
    dir: &Path,
    sha: &str,
    target: &DiffTarget,
) -> Result<FileDiff, GitError> {
    let entry = find(git, dir, sha)?;
    match entry.untracked() {
        Some(untracked) if holds(git, dir, untracked, &target.path)? => {
            let nothing = diff::empty_tree(git, dir)?;
            diff::read_between(git, dir, &nothing, untracked, target)
        }
        _ => diff::read_between(git, dir, entry.base()?, &entry.sha, target),
    }
}

/// The stash whose commit is `sha`, or `NotFound`: dropped, popped, or no
/// stash at all.
fn find(git: &Git, dir: &Path, sha: &str) -> Result<Entry, GitError> {
    entries(git, dir)?
        .into_iter()
        .find(|entry| entry.sha == sha)
        .ok_or_else(|| gone(sha))
}

fn gone(sha: &str) -> GitError {
    GitError::new(GitErrorKind::NotFound, format!("no stash is {sha}"))
}

/// `stash@{index}`, how git names a stash by its place.
fn place(index: usize) -> String {
    format!("stash@{{{index}}}")
}

/// Applies a stash by its id, which git accepts for any stash commit and
/// which no push or drop can shift. Unmerged files after a failure are
/// conflicts, an outcome; anything else is an error.
fn apply_entry(git: &Git, dir: &Path, entry: &Entry) -> Result<Applied, GitError> {
    let output =
        git.output_with_magic(dir, ["stash", "apply", entry.sha.as_str()], Reach::Local)?;
    if output.success {
        return Ok(Applied::Applied);
    }
    let conflicts = integration::conflicts(git, dir)?;
    if conflicts.is_empty() {
        return Err(failure(&output, "stash apply"));
    }
    Ok(Applied::Conflicted { conflicts })
}

/// A refusal read as the integration commands read theirs, and an
/// untracked file in the way as local changes git would overwrite.
fn failure(output: &GitOutput, attempted: &str) -> GitError {
    let error = integration::refusal(output, attempted);
    let lowered = output.stderr.to_lowercase();
    if UNTRACKED_IN_THE_WAY
        .iter()
        .any(|phrase| lowered.contains(phrase))
    {
        return GitError {
            kind: GitErrorKind::WouldOverwrite,
            ..error
        };
    }
    error
}

/// Whether the commit `sha` holds a file at `path`.
fn holds(git: &Git, dir: &Path, sha: &str, path: &str) -> Result<bool, GitError> {
    // `<commit>:<path>` reads everything after the first colon as the path.
    let object = format!("{sha}:{path}");
    Ok(git
        .output(dir, ["cat-file", "-e", object.as_str()], Reach::Local)?
        .success)
}

fn malformed(message: &str) -> GitError {
    GitError::new(GitErrorKind::Failed, message)
}

#[cfg(test)]
mod tests {
    use std::fs;
    use std::path::PathBuf;

    use super::super::changes::FileStatus;
    use super::super::diff::LineKind;
    use super::super::testing::{commit_file, git_in, git_stops, repository, rev_parse};
    use super::*;
    use crate::git::operation::State;

    fn git() -> Git {
        Git::locate().unwrap()
    }

    #[test]
    fn parses_entries_with_every_parent() {
        let stdout = "aaaa\0bbbb cccc dddd\x001700000000\0WIP on main: bbbb base\0\
                      eeee\0ffff 1111\x001600000000\0On feat: idea\0";

        let entries = parse_entries(stdout).unwrap();

        assert_eq!(entries.len(), 2);
        assert_eq!(entries[0].sha, "aaaa");
        assert_eq!(entries[0].parents, ["bbbb", "cccc", "dddd"]);
        assert_eq!(entries[0].internal(), ["cccc", "dddd"]);
        assert_eq!(entries[0].untracked(), Some("dddd"));
        assert_eq!(entries[1].message, "On feat: idea");
        assert_eq!(entries[1].internal(), ["1111"]);
        assert_eq!(entries[1].untracked(), None);
        assert!(parse_entries("").unwrap().is_empty());
    }

    #[test]
    fn refuses_an_entry_cut_short() {
        assert_eq!(
            parse_entries("aaaa\0bbbb\0").unwrap_err().kind,
            GitErrorKind::Failed
        );
        assert_eq!(
            parse_entries("aaaa\0bbbb\0soon\0message\0")
                .unwrap_err()
                .kind,
            GitErrorKind::Failed
        );
    }

    #[test]
    fn names_a_place_as_git_does() {
        assert_eq!(place(0), "stash@{0}");
        assert_eq!(place(12), "stash@{12}");
    }

    #[test]
    fn serializes_a_stash_and_an_outcome_in_camel_and_kebab_case() {
        let stash = Stash {
            index: 1,
            sha: "a".repeat(40),
            base: "b".repeat(40),
            message: "On main: idea".to_owned(),
            date: 1_700_000_000,
        };

        assert_eq!(
            serde_json::to_value(stash).unwrap(),
            serde_json::json!({
                "index": 1,
                "sha": "a".repeat(40),
                "base": "b".repeat(40),
                "message": "On main: idea",
                "date": 1_700_000_000,
            })
        );
        assert_eq!(
            serde_json::to_value(Applied::Applied).unwrap(),
            serde_json::json!({ "kind": "applied" })
        );
    }

    // Integration: real git in temporary folders.

    /// `repo` with `shared.txt` changed and `new.txt` untracked, stashed.
    fn stash_work(repo: &Path, shared: &str, new: &str) -> String {
        fs::write(repo.join("shared.txt"), shared).unwrap();
        fs::write(repo.join("new.txt"), new).unwrap();
        push(&git(), repo).unwrap();
        rev_parse(repo, STASH_REF)
    }

    fn read(repo: &Path, file: &str) -> String {
        fs::read_to_string(repo.join(file)).unwrap()
    }

    fn shas(repo: &Path) -> Vec<String> {
        list(&git(), repo)
            .unwrap()
            .into_iter()
            .map(|stash| stash.sha)
            .collect()
    }

    fn setup() -> (tempfile::TempDir, PathBuf) {
        let dir = tempfile::tempdir().unwrap();
        let repo = repository(dir.path());
        (dir, repo)
    }

    #[test]
    fn lists_nothing_before_anything_is_stashed() {
        let (_dir, repo) = setup();

        assert!(list(&git(), &repo).unwrap().is_empty());
    }

    #[test]
    fn stashes_tracked_and_untracked_changes_and_lists_them_newest_first() {
        let (_dir, repo) = setup();
        let base = rev_parse(&repo, "HEAD");

        let first = stash_work(&repo, "first\n", "one\n");
        fs::write(repo.join("shared.txt"), "second\n").unwrap();
        git_in(&repo, &["stash", "push", "-q", "-m", "an idea"]);
        let stashes = list(&git(), &repo).unwrap();

        assert_eq!(read(&repo, "shared.txt"), "base\n");
        assert!(!repo.join("new.txt").exists());
        assert_eq!(stashes.len(), 2);
        assert_eq!(stashes[0].index, 0);
        assert_eq!(stashes[0].base, base);
        assert_eq!(stashes[0].message, "On main: an idea");
        assert_eq!(stashes[1].sha, first);
        assert_eq!(stashes[1].index, 1);
        assert!(stashes[1].message.starts_with("WIP on main: "));
        assert!(stashes[1].date > 0);
    }

    #[test]
    fn says_when_there_is_nothing_to_stash() {
        let (_dir, repo) = setup();

        let error = push(&git(), &repo).unwrap_err();

        assert_eq!(error.kind, GitErrorKind::NothingToStash);
        assert!(list(&git(), &repo).unwrap().is_empty());
    }

    #[test]
    fn lists_the_files_of_a_stash_with_its_untracked_ones() {
        let (_dir, repo) = setup();
        let sha = stash_work(&repo, "changed\n", "brand new\n");

        let files = files(&git(), &repo, &sha).unwrap();

        let summary: Vec<(&str, FileStatus)> = files
            .iter()
            .map(|file| (file.path.as_str(), file.status))
            .collect();
        assert_eq!(
            summary,
            [
                ("new.txt", FileStatus::Added),
                ("shared.txt", FileStatus::Modified)
            ]
        );
    }

    #[test]
    fn diffs_a_tracked_file_against_the_base_and_an_untracked_one_against_nothing() {
        let (_dir, repo) = setup();
        let sha = stash_work(&repo, "changed\n", "brand new\n");
        let target = |path: &str| DiffTarget {
            path: path.to_owned(),
            old_path: None,
        };

        let tracked = file_diff(&git(), &repo, &sha, &target("shared.txt")).unwrap();
        let untracked = file_diff(&git(), &repo, &sha, &target("new.txt")).unwrap();

        let FileDiff::Text { hunks, .. } = tracked else {
            panic!("a text file read as binary");
        };
        let kinds: Vec<(LineKind, &str)> = hunks[0]
            .lines
            .iter()
            .map(|line| (line.kind, line.content.as_str()))
            .collect();
        assert_eq!(
            kinds,
            [
                (LineKind::Deletion, "base"),
                (LineKind::Addition, "changed")
            ]
        );
        let FileDiff::Text { hunks, .. } = untracked else {
            panic!("a text file read as binary");
        };
        assert_eq!(hunks[0].lines.len(), 1);
        assert_eq!(hunks[0].lines[0].kind, LineKind::Addition);
        assert_eq!(hunks[0].lines[0].content, "brand new");
    }

    #[test]
    fn pops_the_newest_stash_back_and_drops_it() {
        let (_dir, repo) = setup();
        let older = stash_work(&repo, "older\n", "older\n");
        stash_work(&repo, "newer\n", "newer\n");

        let popped = pop(&git(), &repo, None).unwrap();

        assert_eq!(popped, Applied::Applied);
        assert_eq!(read(&repo, "shared.txt"), "newer\n");
        assert_eq!(read(&repo, "new.txt"), "newer\n");
        assert_eq!(shas(&repo), [older]);
    }

    #[test]
    fn applies_a_stash_by_its_id_and_keeps_it() {
        let (_dir, repo) = setup();
        let sha = stash_work(&repo, "kept\n", "kept\n");

        let applied = apply(&git(), &repo, &sha).unwrap();

        assert_eq!(applied, Applied::Applied);
        assert_eq!(read(&repo, "shared.txt"), "kept\n");
        assert_eq!(shas(&repo), [sha]);
    }

    #[test]
    fn pops_the_stash_named_after_its_place_has_shifted() {
        let (_dir, repo) = setup();
        let named = stash_work(&repo, "named\n", "named\n");
        // Read in the UI as stash@{0}, then another push makes it stash@{1}.
        let newer = stash_work(&repo, "newer\n", "newer\n");

        let popped = pop(&git(), &repo, Some(&named)).unwrap();

        assert_eq!(popped, Applied::Applied);
        assert_eq!(read(&repo, "shared.txt"), "named\n");
        assert_eq!(shas(&repo), [newer]);
    }

    #[test]
    fn drops_a_stash_by_its_id() {
        let (_dir, repo) = setup();
        let older = stash_work(&repo, "older\n", "older\n");
        let newer = stash_work(&repo, "newer\n", "newer\n");

        drop(&git(), &repo, &older).unwrap();

        assert_eq!(shas(&repo), [newer]);
        assert_eq!(read(&repo, "shared.txt"), "base\n");
    }

    #[test]
    fn says_a_stash_gone_is_not_found() {
        let (_dir, repo) = setup();
        let sha = stash_work(&repo, "once\n", "once\n");
        drop(&git(), &repo, &sha).unwrap();

        assert_eq!(
            drop(&git(), &repo, &sha).unwrap_err().kind,
            GitErrorKind::NotFound
        );
        assert_eq!(
            apply(&git(), &repo, &sha).unwrap_err().kind,
            GitErrorKind::NotFound
        );
        assert_eq!(
            pop(&git(), &repo, None).unwrap_err().kind,
            GitErrorKind::NotFound
        );
        assert_eq!(
            files(&git(), &repo, "HEAD").unwrap_err().kind,
            GitErrorKind::NotFound
        );
    }

    #[test]
    fn stops_a_conflicting_pop_on_its_conflicts_and_keeps_the_stash() {
        let (_dir, repo) = setup();
        let sha = stash_work(&repo, "stashed\n", "new\n");
        commit_file(&repo, "shared.txt", "committed since\n", "since");

        let popped = pop(&git(), &repo, Some(&sha)).unwrap();

        let Applied::Conflicted { conflicts } = popped else {
            panic!("the pop did not stop on its conflict");
        };
        assert_eq!(conflicts.len(), 1);
        assert_eq!(conflicts[0].path, "shared.txt");
        assert_eq!(shas(&repo), [sha]);
        // No operation to continue or abort: the conflicts are resolved by hand.
        assert_eq!(operation::state(&git(), &repo).unwrap(), State::Idle);
        // Nothing is started on top of unmerged files.
        assert_eq!(
            pop(&git(), &repo, None).unwrap_err().kind,
            GitErrorKind::UnmergedFiles
        );
    }

    #[test]
    fn refuses_a_pop_over_local_changes_with_gits_words() {
        let (_dir, repo) = setup();
        let sha = stash_work(&repo, "stashed\n", "new\n");
        fs::write(repo.join("shared.txt"), "local\n").unwrap();

        let error = pop(&git(), &repo, None).unwrap_err();

        assert_eq!(error.kind, GitErrorKind::WouldOverwrite);
        assert!(error.details.unwrap().contains("shared.txt"));
        assert_eq!(shas(&repo), [sha]);
        assert_eq!(read(&repo, "shared.txt"), "local\n");
    }

    #[test]
    fn refuses_a_pop_whose_untracked_file_is_in_the_way() {
        let (_dir, repo) = setup();
        let sha = stash_work(&repo, "base\n", "stashed\n");
        fs::write(repo.join("new.txt"), "in the way\n").unwrap();

        let error = pop(&git(), &repo, None).unwrap_err();

        assert_eq!(error.kind, GitErrorKind::WouldOverwrite);
        assert_eq!(shas(&repo), [sha]);
        assert_eq!(read(&repo, "new.txt"), "in the way\n");
    }

    #[test]
    fn refuses_to_stash_during_an_operation() {
        let (_dir, repo) = setup();
        git_in(&repo, &["switch", "-q", "-c", "feature"]);
        commit_file(&repo, "shared.txt", "theirs\n", "theirs");
        git_in(&repo, &["switch", "-q", "main"]);
        commit_file(&repo, "shared.txt", "ours\n", "ours");
        git_stops(&repo, &["merge", "feature"]);

        let error = push(&git(), &repo).unwrap_err();

        assert_eq!(error.kind, GitErrorKind::OperationInProgress);
    }
}

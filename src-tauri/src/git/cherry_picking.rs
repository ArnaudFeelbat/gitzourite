//! Cherry-picking commits onto the branch checked out, oldest first.

use std::collections::HashMap;
use std::path::Path;

use super::commit;
use super::error::{GitError, GitErrorKind};
use super::integration::{self, NO_EDITOR, Outcome};
use super::operation;
use super::runner::{Git, Reach};

/// Per commit: its full id, its parents' and its committer date, fields
/// and records ended by NUL (`log -z`).
const CANDIDATE_FORMAT: &str = "--format=%H%x00%P%x00%ct";
const CANDIDATE_FIELDS: usize = 3;

/// A commit to cherry-pick, as the ordering reads it.
#[derive(Debug, Clone, PartialEq, Eq)]
struct Candidate {
    sha: String,
    parents: usize,
    /// Unix seconds.
    committed: i64,
}

/// Applies `commits` (full ids or unique prefixes) onto HEAD, an ancestor
/// always before its descendant and otherwise the oldest committed first,
/// whatever order they were sent in. With `record_origin`, each message
/// gains `(cherry picked from commit …)`. A commit whose changes HEAD
/// already holds is dropped; when all are, nothing was committed. Stopped on
/// conflicts, the sequencer holds the commits still to apply.
pub fn cherry_pick(
    git: &Git,
    dir: &Path,
    commits: &[String],
    record_origin: bool,
) -> Result<Outcome, GitError> {
    if commits.is_empty() {
        return Err(GitError::new(
            GitErrorKind::Failed,
            "there is no commit to cherry-pick",
        ));
    }
    let mut shas: Vec<String> = Vec::with_capacity(commits.len());
    for text in commits {
        let sha = commit::resolve(git, dir, text)?;
        if !shas.contains(&sha) {
            shas.push(sha);
        }
    }
    let candidates = read_candidates(git, dir, &shas)?;
    if let Some(merge) = candidates.iter().find(|candidate| candidate.parents > 1) {
        return Err(GitError::new(
            GitErrorKind::Failed,
            format!(
                "{} is a merge commit, which is not cherry-picked",
                merge.sha
            ),
        ));
    }
    let head = integration::head_sha(git, dir)?;
    operation::require_idle(git, dir)?;
    let ancestry = ancestry(git, dir, &candidates)?;
    let mut args = vec!["cherry-pick", "--empty=drop"];
    if record_origin {
        args.push("-x");
    }
    args.push("--end-of-options");
    args.extend(
        chronological(&candidates, &ancestry)
            .into_iter()
            .filter_map(|index| candidates.get(index))
            .map(|candidate| candidate.sha.as_str()),
    );
    let output = git.output_with_env(dir, args, Reach::Local, NO_EDITOR)?;
    match integration::finish(git, dir, &output, "cherry-pick")? {
        Outcome::Done { head: after } if after == head => Err(GitError::new(
            GitErrorKind::NothingToCommit,
            "the branch holds the changes of every commit already",
        )
        .with_details(output.stdout)),
        outcome => Ok(outcome),
    }
}

/// The commits `shas` with their parents and dates, in the order given.
fn read_candidates(git: &Git, dir: &Path, shas: &[String]) -> Result<Vec<Candidate>, GitError> {
    let mut args = vec!["--no-walk=unsorted", CANDIDATE_FORMAT];
    args.extend(shas.iter().map(String::as_str));
    args.push("--");
    let mut read = parse_candidates(&commit::log(git, dir, &args)?)?;
    shas.iter()
        .map(|sha| {
            read.remove(sha).ok_or_else(|| {
                GitError::new(
                    GitErrorKind::NotFound,
                    format!("git log did not list {sha}"),
                )
            })
        })
        .collect()
}

fn parse_candidates(stdout: &str) -> Result<HashMap<String, Candidate>, GitError> {
    let fields: Vec<&str> = stdout.split_terminator('\0').collect();
    let (records, rest) = fields.as_chunks::<CANDIDATE_FIELDS>();
    if !rest.is_empty() {
        return Err(malformed("a record has the wrong number of fields"));
    }
    records
        .iter()
        .map(|[sha, parents, committed]| {
            let committed = committed
                .parse()
                .map_err(|_| malformed(&format!("{committed} is not a unix date")))?;
            let candidate = Candidate {
                sha: (*sha).to_owned(),
                parents: parents.split_whitespace().count(),
                committed,
            };
            Ok(((*sha).to_owned(), candidate))
        })
        .collect()
}

/// `ancestry[i][j]`: candidate `i` is an ancestor of candidate `j`. One
/// `merge-base` per pair answers both ways: the base of two commits is one
/// of them exactly when it is the other's ancestor. Quadratic in the
/// commits picked, which are a selection made by hand.
fn ancestry(git: &Git, dir: &Path, candidates: &[Candidate]) -> Result<Vec<Vec<bool>>, GitError> {
    let count = candidates.len();
    let mut ancestry = vec![vec![false; count]; count];
    for (i, left) in candidates.iter().enumerate() {
        for (j, right) in candidates.iter().enumerate().skip(i + 1) {
            let Some(base) = merge_base(git, dir, &left.sha, &right.sha)? else {
                continue;
            };
            if let Some(row) = ancestry.get_mut(i)
                && let Some(cell) = row.get_mut(j)
            {
                *cell = base == left.sha;
            }
            if let Some(row) = ancestry.get_mut(j)
                && let Some(cell) = row.get_mut(i)
            {
                *cell = base == right.sha;
            }
        }
    }
    Ok(ancestry)
}

/// The best common ancestor of two commits, `None` for unrelated histories.
fn merge_base(git: &Git, dir: &Path, left: &str, right: &str) -> Result<Option<String>, GitError> {
    let output = git.output(
        dir,
        ["merge-base", "--end-of-options", left, right],
        Reach::Local,
    )?;
    if output.success {
        return Ok(Some(output.stdout.trim().to_owned()));
    }
    // No common ancestor exits 1 silently.
    if output.stderr.trim().is_empty() {
        return Ok(None);
    }
    Err(integration::refusal(&output, "merge-base"))
}

/// The order to apply the candidates in, as indexes: at each step, of the
/// candidates none of whose remaining ancestors is left, the one committed
/// first, and of those the one given first. A descendant committed before
/// its ancestor (a clock that was wrong) still comes after it.
fn chronological(candidates: &[Candidate], ancestry: &[Vec<bool>]) -> Vec<usize> {
    let is_ancestor = |i: usize, j: usize| {
        ancestry
            .get(i)
            .and_then(|row| row.get(j))
            .copied()
            .unwrap_or(false)
    };
    let mut remaining: Vec<usize> = (0..candidates.len()).collect();
    let mut order = Vec::with_capacity(candidates.len());
    while !remaining.is_empty() {
        let ready = remaining
            .iter()
            .copied()
            .filter(|&j| !remaining.iter().any(|&i| i != j && is_ancestor(i, j)))
            .min_by_key(|&j| (candidates.get(j).map(|c| c.committed), j))
            // The ancestry of commits has no cycle; should it ever read as
            // one, the order given breaks it rather than looping.
            .or_else(|| remaining.first().copied());
        let Some(next) = ready else {
            break;
        };
        remaining.retain(|&index| index != next);
        order.push(next);
    }
    order
}

fn malformed(reason: &str) -> GitError {
    GitError::new(
        GitErrorKind::Failed,
        format!("git log printed something unexpected: {reason}"),
    )
}

#[cfg(test)]
mod tests {
    use std::fs;

    use super::super::testing::{commit_file, git_at, git_in, git_stops, repository, rev_parse};
    use super::*;
    use crate::git::operation::State;

    fn git() -> Git {
        Git::locate().unwrap()
    }

    fn candidate(sha: &str, committed: i64) -> Candidate {
        Candidate {
            sha: sha.to_owned(),
            parents: 1,
            committed,
        }
    }

    /// A matrix where `pairs` (ancestor, descendant) hold.
    fn related(count: usize, pairs: &[(usize, usize)]) -> Vec<Vec<bool>> {
        let mut ancestry = vec![vec![false; count]; count];
        for &(ancestor, descendant) in pairs {
            ancestry[ancestor][descendant] = true;
        }
        ancestry
    }

    /// Commits `file` with `content` on the branch checked out at
    /// `timestamp`, and returns its sha.
    fn commit_at(repo: &Path, timestamp: i64, file: &str, content: &str) -> String {
        fs::write(repo.join(file), content).unwrap();
        git_in(repo, &["add", "--", file]);
        git_at(repo, timestamp, &["commit", "-q", "-m", file]);
        rev_parse(repo, "HEAD")
    }

    /// `feature` with three commits, one file each, after a commit of
    /// main's own; checked out on main.
    fn three_on_feature(repo: &Path) -> [String; 3] {
        git_in(repo, &["switch", "-q", "-c", "feature"]);
        let first = commit_at(repo, 1_000, "one.txt", "1\n");
        let second = commit_at(repo, 2_000, "two.txt", "2\n");
        let third = commit_at(repo, 3_000, "three.txt", "3\n");
        git_in(repo, &["switch", "-q", "main"]);
        commit_at(repo, 4_000, "main.txt", "main\n");
        [first, second, third]
    }

    fn subjects(repo: &Path, count: &str) -> Vec<String> {
        git_in(repo, &["log", "--format=%s", "-n", count])
            .lines()
            .map(str::to_owned)
            .collect()
    }

    #[test]
    fn orders_unrelated_commits_by_date_then_as_given() {
        let candidates = [candidate("c", 30), candidate("a", 10), candidate("b", 10)];

        let order = chronological(&candidates, &related(3, &[]));

        assert_eq!(order, [1, 2, 0]);
    }

    #[test]
    fn puts_an_ancestor_before_its_descendant_whatever_the_dates() {
        // `0` is committed first by the clock but descends from `1`.
        let candidates = [candidate("child", 10), candidate("parent", 20)];

        let order = chronological(&candidates, &related(2, &[(1, 0)]));

        assert_eq!(order, [1, 0]);
    }

    #[test]
    fn orders_by_date_among_commits_whose_ancestors_are_placed() {
        // 0 -> 2 is a chain; 1 is unrelated and dated between them.
        let candidates = [candidate("a", 10), candidate("b", 20), candidate("c", 30)];

        let order = chronological(&candidates, &related(3, &[(0, 2)]));

        assert_eq!(order, [0, 1, 2]);
    }

    #[test]
    fn parses_shas_parents_and_dates() {
        let stdout = ["aaa", "p1 p2", "100", "bbb", "", "200", ""].join("\0");

        let read = parse_candidates(&stdout).unwrap();

        assert_eq!(read["aaa"].parents, 2);
        assert_eq!(read["aaa"].committed, 100);
        assert_eq!(read["bbb"].parents, 0);
        assert!(parse_candidates("aaa\0p1\0").is_err());
    }

    #[test]
    fn applies_commits_sent_newest_first_oldest_first() {
        let dir = tempfile::tempdir().unwrap();
        let repo = repository(dir.path());
        let [first, second, third] = three_on_feature(&repo);
        let before = rev_parse(&repo, "HEAD");

        let outcome = cherry_pick(&git(), &repo, &[third, first, second], false).unwrap();

        assert_eq!(
            outcome,
            Outcome::Done {
                head: rev_parse(&repo, "HEAD")
            }
        );
        assert_eq!(subjects(&repo, "3"), ["three.txt", "two.txt", "one.txt"]);
        assert_eq!(rev_parse(&repo, "HEAD~3"), before);
        assert!(!head_message(&repo).contains("cherry picked from"));
    }

    #[test]
    fn puts_a_parent_first_even_when_its_clock_was_later() {
        let dir = tempfile::tempdir().unwrap();
        let repo = repository(dir.path());
        git_in(&repo, &["switch", "-q", "-c", "feature"]);
        let parent = commit_at(&repo, 5_000, "parent.txt", "p\n");
        let child = commit_at(&repo, 1_000, "child.txt", "c\n");
        git_in(&repo, &["switch", "-q", "main"]);

        cherry_pick(&git(), &repo, &[child, parent], false).unwrap();

        assert_eq!(subjects(&repo, "2"), ["child.txt", "parent.txt"]);
    }

    #[test]
    fn records_the_origin_when_asked() {
        let dir = tempfile::tempdir().unwrap();
        let repo = repository(dir.path());
        let [first, ..] = three_on_feature(&repo);

        cherry_pick(&git(), &repo, &[first[..7].to_owned()], true).unwrap();

        assert!(head_message(&repo).contains(&format!("(cherry picked from commit {first})")));
    }

    #[test]
    fn reads_commits_already_applied_as_nothing_to_commit() {
        let dir = tempfile::tempdir().unwrap();
        let repo = repository(dir.path());
        let [first, ..] = three_on_feature(&repo);
        git_in(&repo, &["cherry-pick", &first]);
        let before = rev_parse(&repo, "HEAD");

        let error = cherry_pick(&git(), &repo, &[first], false).unwrap_err();

        assert_eq!(error.kind, GitErrorKind::NothingToCommit);
        assert_eq!(rev_parse(&repo, "HEAD"), before);
        assert_eq!(operation::state(&git(), &repo).unwrap(), State::Idle);
    }

    #[test]
    fn stops_on_the_second_of_three_then_continues_or_aborts() {
        let dir = tempfile::tempdir().unwrap();
        let repo = repository(dir.path());
        git_in(&repo, &["switch", "-q", "-c", "feature"]);
        let first = commit_at(&repo, 1_000, "one.txt", "1\n");
        let second = commit_at(&repo, 2_000, "shared.txt", "theirs\n");
        let third = commit_at(&repo, 3_000, "three.txt", "3\n");
        git_in(&repo, &["switch", "-q", "main"]);
        commit_at(&repo, 4_000, "shared.txt", "ours\n");
        let before = rev_parse(&repo, "HEAD");
        let picks = [third, second, first];

        let stopped = cherry_pick(&git(), &repo, &picks, false).unwrap();
        let status = operation::status(&git(), &repo).unwrap();
        operation::abort_operation(&git(), &repo).unwrap();
        let aborted = rev_parse(&repo, "HEAD");
        cherry_pick(&git(), &repo, &picks, false).unwrap();
        fs::write(repo.join("shared.txt"), "resolved\n").unwrap();
        operation::mark_resolved(&git(), &repo, "shared.txt").unwrap();
        let continued = operation::continue_operation(&git(), &repo).unwrap();

        assert!(matches!(stopped, Outcome::Conflicted { .. }));
        assert_eq!(status.operation, operation::Operation::CherryPick);
        assert_eq!(status.conflicts[0].path, "shared.txt");
        assert_eq!(aborted, before);
        assert_eq!(
            continued,
            Outcome::Done {
                head: rev_parse(&repo, "HEAD")
            }
        );
        assert_eq!(subjects(&repo, "3"), ["three.txt", "shared.txt", "one.txt"]);
        assert_eq!(operation::state(&git(), &repo).unwrap(), State::Idle);
    }

    #[test]
    fn continues_into_the_next_conflict() {
        let dir = tempfile::tempdir().unwrap();
        let repo = repository(dir.path());
        commit_file(&repo, "other.txt", "base\n", "other base");
        git_in(&repo, &["switch", "-q", "-c", "feature"]);
        let first = commit_at(&repo, 1_000, "shared.txt", "theirs\n");
        let second = commit_at(&repo, 2_000, "other.txt", "theirs\n");
        git_in(&repo, &["switch", "-q", "main"]);
        commit_file(&repo, "shared.txt", "ours\n", "ours");
        commit_file(&repo, "other.txt", "ours\n", "ours");

        cherry_pick(&git(), &repo, &[first, second], false).unwrap();
        fs::write(repo.join("shared.txt"), "resolved\n").unwrap();
        operation::mark_resolved(&git(), &repo, "shared.txt").unwrap();
        let again = operation::continue_operation(&git(), &repo).unwrap();

        let Outcome::Conflicted { conflicts } = again else {
            panic!("the cherry-pick did not stop on the next commit");
        };
        assert_eq!(conflicts[0].path, "other.txt");
        assert_eq!(operation::state(&git(), &repo).unwrap(), State::CherryPick);
    }

    #[test]
    fn refuses_merges_empty_lists_unknown_commits_and_busy_trees() {
        let dir = tempfile::tempdir().unwrap();
        let repo = repository(dir.path());
        let [first, ..] = three_on_feature(&repo);
        git_in(&repo, &["merge", "-q", "--no-ff", "--no-edit", "feature"]);
        let merge = rev_parse(&repo, "HEAD");
        git_in(&repo, &["reset", "-q", "--keep", "HEAD~1"]);

        let merge_error = cherry_pick(&git(), &repo, &[merge], false).unwrap_err();
        let empty = cherry_pick(&git(), &repo, &[], false).unwrap_err();
        let unknown = cherry_pick(&git(), &repo, &["HEAD".to_owned()], false).unwrap_err();
        fs::write(repo.join("one.txt"), "dirty\n").unwrap();
        let dirty = cherry_pick(&git(), &repo, std::slice::from_ref(&first), false).unwrap_err();
        fs::remove_file(repo.join("one.txt")).unwrap();
        git_in(&repo, &["switch", "-q", "-c", "conflicting"]);
        commit_file(&repo, "shared.txt", "a\n", "a");
        git_in(&repo, &["switch", "-q", "main"]);
        commit_file(&repo, "shared.txt", "b\n", "b");
        git_stops(&repo, &["merge", "conflicting"]);
        let busy = cherry_pick(&git(), &repo, &[first], false).unwrap_err();

        assert_eq!(merge_error.kind, GitErrorKind::Failed);
        assert_eq!(empty.kind, GitErrorKind::Failed);
        assert_eq!(unknown.kind, GitErrorKind::NotFound);
        assert_eq!(dirty.kind, GitErrorKind::WouldOverwrite);
        assert_eq!(busy.kind, GitErrorKind::OperationInProgress);
    }

    fn head_message(dir: &Path) -> String {
        git_in(dir, &["log", "-1", "--format=%B"])
    }
}

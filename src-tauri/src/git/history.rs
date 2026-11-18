use std::cmp::Reverse;
use std::collections::HashSet;
use std::path::Path;

use serde::{Deserialize, Serialize};

use super::commit::{self, CommitSummary};
use super::error::{GitError, GitErrorKind};
use super::runner::{Git, Reach};

/// Commits per page: enough to fill a tall window several times over, few
/// enough that a page reads in a blink on a large repository.
const PAGE_SIZE: usize = 200;

/// Per matching commit: its id and committer date, to merge two searches.
const MATCH_FORMAT: &str = "--format=%H%x00%ct";

/// Which commits the history shows.
#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HistoryFilter {
    /// Also follow the remote branches.
    pub remotes: bool,
    /// Also follow the tags.
    pub tags: bool,
    /// Text to look for; blank shows every commit.
    pub text: String,
}

/// One page of the history, newest first.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HistoryPage {
    pub commits: Vec<CommitSummary>,
    /// Whether a page follows this one.
    pub has_more: bool,
}

/// A commit a text search found, with the date it is ordered by.
#[derive(Debug, Clone, PartialEq, Eq)]
struct Match {
    sha: String,
    committer_date: i64,
}

/// The page of the history that starts `skip` commits in.
///
/// The commits are those reachable from the local branches, from the
/// remote branches and the tags when the filter asks for them, and from
/// HEAD (a detached HEAD has commits on no branch). Without text, they come
/// in `--date-order`.
///
/// With text, a commit matches when any of these holds, case-insensitively
/// and with the text taken literally:
/// - the text is 4 to 64 hex characters naming it by a unique prefix of its
///   id (an ambiguous or unknown prefix names nothing). That commit comes
///   first;
/// - its message, subject or body, contains the text;
/// - its author's name or email contains the text.
///
/// The message and author matches follow, newest committer date first.
/// Git ANDs `--grep` with `--author`, so each is a search of its own and
/// the union is made here.
pub fn page(
    git: &Git,
    dir: &Path,
    filter: &HistoryFilter,
    skip: usize,
) -> Result<HistoryPage, GitError> {
    let head = commit::verify(git, dir, "HEAD")?;
    let refs = log_refs(filter, head.is_some());
    let text = filter.text.trim();
    if text.is_empty() {
        unfiltered_page(git, dir, &refs, skip)
    } else {
        search_page(git, dir, &refs, text, skip)
    }
}

/// The revisions the log starts from. `--all` would also follow the stash
/// and notes, which are not history. An unborn HEAD is left out: `git log
/// HEAD` fails in an empty repository.
fn log_refs(filter: &HistoryFilter, head_has_commit: bool) -> Vec<&'static str> {
    let mut refs = vec!["--branches"];
    if filter.remotes {
        refs.push("--remotes");
    }
    if filter.tags {
        refs.push("--tags");
    }
    if head_has_commit {
        refs.push("HEAD");
    }
    refs
}

fn unfiltered_page(
    git: &Git,
    dir: &Path,
    refs: &[&str],
    skip: usize,
) -> Result<HistoryPage, GitError> {
    let skip = format!("--skip={skip}");
    // One more than a page tells whether another page follows.
    let count = format!("--max-count={}", PAGE_SIZE + 1);
    let mut args = vec!["--date-order", &skip, &count];
    args.extend(refs);
    // A file named like a revision (`HEAD`) must not make it ambiguous.
    args.push("--");
    let mut commits = commit::summaries(git, dir, &args)?;
    let has_more = commits.len() > PAGE_SIZE;
    commits.truncate(PAGE_SIZE);
    Ok(HistoryPage { commits, has_more })
}

fn search_page(
    git: &Git,
    dir: &Path,
    refs: &[&str],
    text: &str,
    skip: usize,
) -> Result<HistoryPage, GitError> {
    let named = match commit::find(git, dir, text)? {
        Some(sha) if is_reachable(git, dir, &sha, refs)? => Some(sha),
        _ => None,
    };
    let by_message = search(git, dir, refs, &format!("--grep={text}"))?;
    let by_author = search(git, dir, refs, &format!("--author={text}"))?;
    let found = merge_matches(named, by_message, by_author);
    let (shas, has_more) = page_of(&found, skip);
    if shas.is_empty() {
        return Ok(HistoryPage {
            commits: Vec::new(),
            has_more,
        });
    }
    // Lists the commits as given, in the order given, without their
    // ancestors.
    let mut args = vec!["--no-walk=unsorted"];
    args.extend(shas.iter().map(String::as_str));
    args.push("--");
    Ok(HistoryPage {
        commits: commit::summaries(git, dir, &args)?,
        has_more,
    })
}

/// Whether `sha` is in the history the refs show: `rev-list` lists nothing
/// when every commit reachable from `sha` is reachable from them.
fn is_reachable(git: &Git, dir: &Path, sha: &str, refs: &[&str]) -> Result<bool, GitError> {
    let mut args = vec!["rev-list", "--max-count=1", sha, "--not"];
    args.extend(refs);
    args.push("--");
    Ok(git.run(dir, args, Reach::Local)?.trim().is_empty())
}

/// The commits `pattern` (`--grep=` or `--author=`) matches, as a
/// case-insensitive fixed string, in the history the refs show.
fn search(git: &Git, dir: &Path, refs: &[&str], pattern: &str) -> Result<Vec<Match>, GitError> {
    let mut args = vec!["-i", "-F", "--date-order", MATCH_FORMAT, pattern];
    args.extend(refs);
    args.push("--");
    parse_matches(&commit::log(git, dir, &args)?)
}

/// `git log -z` with `MATCH_FORMAT`: id and date, each ending with a NUL.
fn parse_matches(stdout: &str) -> Result<Vec<Match>, GitError> {
    let fields: Vec<&str> = stdout.split_terminator('\0').collect();
    let (pairs, rest) = fields.as_chunks::<2>();
    if !rest.is_empty() {
        return Err(GitError::new(
            GitErrorKind::Failed,
            "a search printed an id without its date",
        ));
    }
    pairs
        .iter()
        .map(|&[sha, date]| {
            let committer_date = date.parse().map_err(|_| {
                GitError::new(GitErrorKind::Failed, format!("{date} is not a unix date"))
            })?;
            Ok(Match {
                sha: sha.to_owned(),
                committer_date,
            })
        })
        .collect()
}

/// The commit named by its id first, then the message and author matches
/// once each, newest committer date first. The sort is stable, so commits
/// of the same date keep git's order, the message matches first.
fn merge_matches(
    named: Option<String>,
    by_message: Vec<Match>,
    by_author: Vec<Match>,
) -> Vec<String> {
    let mut seen: HashSet<String> = named.iter().cloned().collect();
    let mut found: Vec<Match> = by_message
        .into_iter()
        .chain(by_author)
        .filter(|found| seen.insert(found.sha.clone()))
        .collect();
    found.sort_by_key(|found| Reverse(found.committer_date));
    named
        .into_iter()
        .chain(found.into_iter().map(|found| found.sha))
        .collect()
}

/// The ids of the page that starts `skip` in, and whether more follow.
fn page_of(found: &[String], skip: usize) -> (&[String], bool) {
    let start = skip.min(found.len());
    let end = skip.saturating_add(PAGE_SIZE).min(found.len());
    (&found[start..end], end < found.len())
}

#[cfg(test)]
mod tests {
    use std::fs;

    use super::super::testing::{git_at, git_in};
    use super::*;

    fn filter(remotes: bool, tags: bool, text: &str) -> HistoryFilter {
        HistoryFilter {
            remotes,
            tags,
            text: text.to_owned(),
        }
    }

    fn found(sha: &str, committer_date: i64) -> Match {
        Match {
            sha: sha.to_owned(),
            committer_date,
        }
    }

    #[test]
    fn follows_the_branches_and_what_the_filter_adds() {
        assert_eq!(
            log_refs(&filter(false, false, ""), true),
            ["--branches", "HEAD"]
        );
        assert_eq!(
            log_refs(&filter(true, true, ""), true),
            ["--branches", "--remotes", "--tags", "HEAD"]
        );
        assert_eq!(
            log_refs(&filter(false, true, ""), false),
            ["--branches", "--tags"]
        );
    }

    #[test]
    fn puts_the_named_commit_first_then_the_rest_newest_first_once_each() {
        let merged = merge_matches(
            Some("named".to_owned()),
            vec![found("m-new", 30), found("both", 20), found("named", 10)],
            vec![found("a-newest", 40), found("both", 20), found("a-tie", 20)],
        );

        assert_eq!(merged, ["named", "a-newest", "m-new", "both", "a-tie"]);
    }

    #[test]
    fn merges_matches_without_a_named_commit() {
        assert_eq!(
            merge_matches(None, vec![found("m", 1)], vec![found("a", 2)]),
            ["a", "m"]
        );
        assert!(merge_matches(None, Vec::new(), Vec::new()).is_empty());
    }

    #[test]
    fn slices_a_page_of_matches() {
        let found: Vec<String> = (0..PAGE_SIZE + 5).map(|index| index.to_string()).collect();

        let (first, more_after_first) = page_of(&found, 0);
        let (second, more_after_second) = page_of(&found, PAGE_SIZE);
        let (beyond, more_beyond) = page_of(&found, usize::MAX);

        assert_eq!(first.len(), PAGE_SIZE);
        assert!(more_after_first);
        assert_eq!(second, &found[PAGE_SIZE..]);
        assert!(!more_after_second);
        assert!(beyond.is_empty());
        assert!(!more_beyond);
    }

    #[test]
    fn parses_search_matches() {
        assert_eq!(
            parse_matches("aaaa\x001700000000\0bbbb\x001600000000\0").unwrap(),
            [found("aaaa", 1_700_000_000), found("bbbb", 1_600_000_000)]
        );
        assert!(parse_matches("").unwrap().is_empty());
        assert_eq!(
            parse_matches("aaaa\0").unwrap_err().kind,
            GitErrorKind::Failed
        );
    }

    #[test]
    fn deserializes_the_filter_from_camel_case() {
        let parsed: HistoryFilter = serde_json::from_value(
            serde_json::json!({ "remotes": true, "tags": false, "text": " bob " }),
        )
        .unwrap();

        assert_eq!(parsed, filter(true, false, " bob "));
    }

    #[test]
    fn serializes_a_page_in_camel_case() {
        let page = HistoryPage {
            commits: Vec::new(),
            has_more: true,
        };

        assert_eq!(
            serde_json::to_value(page).unwrap(),
            serde_json::json!({ "commits": [], "hasMore": true })
        );
    }

    // Integration: real git in temporary folders.

    /// The first commit's date; each next commit is a minute later, so date
    /// order is the order of creation.
    const EPOCH: i64 = 1_700_000_000;
    const MINUTE: i64 = 60;

    fn git() -> Git {
        Git::locate().unwrap()
    }

    fn head(dir: &Path) -> String {
        git_in(dir, &["rev-parse", "HEAD"]).trim().to_owned()
    }

    fn commit_at(dir: &Path, timestamp: i64, message: &str) -> String {
        git_at(
            dir,
            timestamp,
            &["commit", "-q", "--allow-empty", "-m", message],
        );
        head(dir)
    }

    fn subjects(page: &HistoryPage) -> Vec<&str> {
        page.commits
            .iter()
            .map(|commit| commit.subject.as_str())
            .collect()
    }

    fn everything() -> HistoryFilter {
        filter(true, true, "")
    }

    #[test]
    fn pages_a_linear_history() {
        let dir = tempfile::tempdir().unwrap();
        git_in(dir.path(), &["init", "-q"]);
        let total = PAGE_SIZE + 3;
        for index in 0..total {
            let offset = i64::try_from(index).unwrap() * MINUTE;
            commit_at(dir.path(), EPOCH + offset, &format!("commit {index}"));
        }

        let first = page(&git(), dir.path(), &everything(), 0).unwrap();
        let second = page(&git(), dir.path(), &everything(), PAGE_SIZE).unwrap();

        assert_eq!(first.commits.len(), PAGE_SIZE);
        assert!(first.has_more);
        assert_eq!(first.commits[0].subject, format!("commit {}", total - 1));
        assert_eq!(subjects(&second), ["commit 2", "commit 1", "commit 0"]);
        assert!(!second.has_more);
        assert!(second.commits[2].parents.is_empty());
    }

    #[test]
    fn reads_an_empty_repository_as_no_commit() {
        let dir = tempfile::tempdir().unwrap();
        git_in(dir.path(), &["init", "-q"]);

        let empty = page(&git(), dir.path(), &everything(), 0).unwrap();
        let searched = page(&git(), dir.path(), &filter(true, true, "abcd"), 0).unwrap();

        assert_eq!(
            empty,
            HistoryPage {
                commits: Vec::new(),
                has_more: false
            }
        );
        assert!(searched.commits.is_empty());
    }

    #[test]
    fn orders_branches_and_merges_by_date_with_every_parent() {
        let dir = tempfile::tempdir().unwrap();
        git_in(dir.path(), &["init", "-q"]);
        let root = commit_at(dir.path(), EPOCH, "root");
        git_in(dir.path(), &["checkout", "-q", "-b", "one"]);
        let one = commit_at(dir.path(), EPOCH + MINUTE, "one");
        git_in(dir.path(), &["checkout", "-q", "-b", "two", &root]);
        let two = commit_at(dir.path(), EPOCH + 2 * MINUTE, "two");
        git_in(dir.path(), &["checkout", "-q", "-b", "three", &root]);
        let three = commit_at(dir.path(), EPOCH + 3 * MINUTE, "three");
        git_in(dir.path(), &["checkout", "-q", "main"]);
        let main = commit_at(dir.path(), EPOCH + 4 * MINUTE, "main");
        git_at(
            dir.path(),
            EPOCH + 5 * MINUTE,
            &["merge", "-q", "--no-ff", "-m", "merge one", "one"],
        );
        let merge = head(dir.path());
        git_at(
            dir.path(),
            EPOCH + 6 * MINUTE,
            &["merge", "-q", "--no-ff", "-m", "octopus", "two", "three"],
        );

        let history = page(&git(), dir.path(), &everything(), 0).unwrap();

        assert_eq!(
            subjects(&history),
            [
                "octopus",
                "merge one",
                "main",
                "three",
                "two",
                "one",
                "root"
            ]
        );
        assert_eq!(history.commits[0].parents, [merge, two, three]);
        assert_eq!(history.commits[1].parents, [main, one]);
    }

    #[test]
    fn follows_remote_branches_and_tags_only_when_asked() {
        let dir = tempfile::tempdir().unwrap();
        let source = dir.path().join("source");
        fs::create_dir(&source).unwrap();
        git_in(&source, &["init", "-q"]);
        commit_at(&source, EPOCH, "shared");
        let clone = dir.path().join("clone");
        git_in(
            dir.path(),
            &[
                "clone",
                "-q",
                source.to_str().unwrap(),
                clone.to_str().unwrap(),
            ],
        );
        commit_at(&source, EPOCH + MINUTE, "on the remote");
        git_in(&clone, &["fetch", "-q"]);
        git_in(&clone, &["checkout", "-q", "-b", "tagged"]);
        commit_at(&clone, EPOCH + 2 * MINUTE, "tagged only");
        git_in(&clone, &["tag", "-a", "v1", "-m", "version one"]);
        git_in(&clone, &["checkout", "-q", "main"]);
        git_in(&clone, &["branch", "-q", "-D", "tagged"]);

        let local = page(&git(), &clone, &filter(false, false, ""), 0).unwrap();
        let with_remotes = page(&git(), &clone, &filter(true, false, ""), 0).unwrap();
        let with_tags = page(&git(), &clone, &filter(false, true, ""), 0).unwrap();

        assert_eq!(subjects(&local), ["shared"]);
        assert_eq!(subjects(&with_remotes), ["on the remote", "shared"]);
        assert_eq!(subjects(&with_tags), ["tagged only", "shared"]);
    }

    #[test]
    fn follows_a_detached_head() {
        let dir = tempfile::tempdir().unwrap();
        git_in(dir.path(), &["init", "-q"]);
        commit_at(dir.path(), EPOCH, "on main");
        git_in(dir.path(), &["checkout", "-q", "--detach"]);
        commit_at(dir.path(), EPOCH + MINUTE, "detached");
        // A file named like the revision must not make the log ambiguous.
        fs::write(dir.path().join("HEAD"), "").unwrap();

        let history = page(&git(), dir.path(), &everything(), 0).unwrap();

        assert_eq!(subjects(&history), ["detached", "on main"]);
    }

    #[test]
    fn searches_messages_authors_and_ids_together() {
        let dir = tempfile::tempdir().unwrap();
        git_in(dir.path(), &["init", "-q"]);
        let named = commit_at(dir.path(), EPOCH, "unrelated");
        commit_at(
            dir.path(),
            EPOCH + MINUTE,
            "fix the parser\n\nreported by Zoé",
        );
        git_at(
            dir.path(),
            EPOCH + 2 * MINUTE,
            &[
                "commit",
                "-q",
                "--allow-empty",
                "--author=Zoe Martin <zoe@example.com>",
                "-m",
                "by her",
            ],
        );
        commit_at(dir.path(), EPOCH + 3 * MINUTE, "zoe in the subject");
        commit_at(dir.path(), EPOCH + 4 * MINUTE, "nothing");

        let by_text = page(&git(), dir.path(), &filter(false, false, "  ZOE "), 0).unwrap();
        let by_email = page(&git(), dir.path(), &filter(false, false, "example.com"), 0).unwrap();
        let by_body = page(&git(), dir.path(), &filter(false, false, "zoé"), 0).unwrap();
        let by_id = page(&git(), dir.path(), &filter(false, false, &named[..7]), 0).unwrap();
        let literal = page(&git(), dir.path(), &filter(false, false, "fix.*parser"), 0).unwrap();

        assert_eq!(subjects(&by_text), ["zoe in the subject", "by her"]);
        assert_eq!(subjects(&by_email), ["by her"]);
        assert_eq!(subjects(&by_body), ["fix the parser"]);
        assert_eq!(subjects(&by_id), ["unrelated"]);
        assert!(!by_id.has_more);
        assert!(literal.commits.is_empty());
    }

    #[test]
    fn puts_a_commit_named_by_its_id_before_text_matches() {
        let dir = tempfile::tempdir().unwrap();
        git_in(dir.path(), &["init", "-q"]);
        let named = commit_at(dir.path(), EPOCH, "first");
        let prefix = &named[..6];
        commit_at(dir.path(), EPOCH + MINUTE, &format!("mentions {prefix}"));

        let history = page(&git(), dir.path(), &filter(false, false, prefix), 0).unwrap();

        assert_eq!(subjects(&history), ["first", &format!("mentions {prefix}")]);
    }

    #[test]
    fn leaves_out_a_named_commit_outside_the_shown_history() {
        let dir = tempfile::tempdir().unwrap();
        git_in(dir.path(), &["init", "-q"]);
        commit_at(dir.path(), EPOCH, "kept");
        git_in(dir.path(), &["checkout", "-q", "-b", "gone"]);
        let gone = commit_at(dir.path(), EPOCH + MINUTE, "gone");
        git_in(dir.path(), &["checkout", "-q", "main"]);
        git_in(dir.path(), &["branch", "-q", "-D", "gone"]);

        let history = page(&git(), dir.path(), &filter(false, false, &gone), 0).unwrap();

        assert!(history.commits.is_empty());
    }

    #[test]
    fn reports_a_folder_outside_any_repository() {
        let dir = tempfile::tempdir().unwrap();

        let error = page(&git(), dir.path(), &everything(), 0).unwrap_err();

        assert_eq!(error.kind, GitErrorKind::NotARepository);
    }
}

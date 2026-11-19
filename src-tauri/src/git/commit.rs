use std::path::Path;

use serde::Serialize;

use super::changes::{self, ChangedFile};
use super::error::{GitError, GitErrorKind, classify_stderr};
use super::runner::{Git, Reach};

/// The shortest text read as a commit id: git's own minimum abbreviation.
/// Shorter hex would match too many commits to mean one.
const MIN_SHA_LENGTH: usize = 4;
/// A full sha-256 id; a sha-1 id is 40.
const MAX_SHA_LENGTH: usize = 64;

/// One record per commit, fields separated by NUL: no name, email or
/// subject can hold a NUL, whatever else it holds (tabs, newlines in a
/// body). `git log -z` ends every record with a NUL too.
const SUMMARY_FORMAT: &str = "--format=%H%x00%P%x00%an%x00%ae%x00%at%x00%cn%x00%ce%x00%ct%x00%s";
/// The summary's fields, with the full raw message in place of the subject.
const DETAIL_FORMAT: &str = "--format=%H%x00%P%x00%an%x00%ae%x00%at%x00%cn%x00%ce%x00%ct%x00%B";
/// The number of fields both formats print per commit.
const RECORD_FIELDS: usize = 9;

/// A user's `log.showSignature` would interleave gpg's report with the
/// records; the formats above must be all git prints.
const LOG_CONFIG: [&str; 2] = ["-c", "log.showSignature=false"];

/// Who wrote or committed a commit, and when.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Signature {
    pub name: String,
    pub email: String,
    /// Unix seconds.
    pub date: i64,
}

/// A commit as the history graph shows it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CommitSummary {
    /// The full id.
    pub sha: String,
    /// Full ids, the first parent first; none for a root commit.
    pub parents: Vec<String>,
    pub author: Signature,
    pub committer: Signature,
    /// The message's first line.
    pub subject: String,
}

/// A commit as its detail panel shows it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CommitDetail {
    pub sha: String,
    pub parents: Vec<String>,
    pub author: Signature,
    pub committer: Signature,
    /// The whole message, subject and body, without its trailing newlines.
    pub message: String,
    /// What changed against the first parent, or against nothing for a root
    /// commit.
    pub files: Vec<ChangedFile>,
}

/// The fields every record starts with.
struct Header {
    sha: String,
    parents: Vec<String>,
    author: Signature,
    committer: Signature,
}

/// Runs `git log -z <args>` with the configuration that keeps its output
/// to the format asked for.
pub fn log(git: &Git, dir: &Path, args: &[&str]) -> Result<String, GitError> {
    let mut command = LOG_CONFIG.to_vec();
    command.extend(["log", "-z"]);
    command.extend(args);
    git.run(dir, command, Reach::Local)
}

/// The summaries of the commits `git log <args>` lists, in its order.
pub fn summaries(git: &Git, dir: &Path, args: &[&str]) -> Result<Vec<CommitSummary>, GitError> {
    let mut command = vec![SUMMARY_FORMAT];
    command.extend(args);
    parse_summaries(&log(git, dir, &command)?)
}

/// The commit `text` names, with its message and changed files. `text` is
/// a full id or a unique prefix of one; anything else is `NotFound`.
pub fn detail(git: &Git, dir: &Path, text: &str) -> Result<CommitDetail, GitError> {
    let sha = resolve(git, dir, text)?;
    let stdout = log(git, dir, &[DETAIL_FORMAT, "--max-count=1", &sha, "--"])?;
    let (header, message) = parse_detail(&stdout)?;
    let files = changes::read(
        git,
        dir,
        &header.sha,
        header.parents.first().map(String::as_str),
    )?;
    Ok(CommitDetail {
        sha: header.sha,
        parents: header.parents,
        author: header.author,
        committer: header.committer,
        message,
        files,
    })
}

/// The first parent of the commit `sha`, `None` for a root commit.
pub fn first_parent(git: &Git, dir: &Path, sha: &str) -> Result<Option<String>, GitError> {
    Ok(parents(git, dir, sha)?.into_iter().next())
}

/// The parents of the commit `sha`, the first parent first; none for a
/// root commit.
pub fn parents(git: &Git, dir: &Path, sha: &str) -> Result<Vec<String>, GitError> {
    // Prints the commit then its parents, on one line.
    let stdout = git.run(
        dir,
        ["rev-list", "--parents", "--max-count=1", sha, "--"],
        Reach::Local,
    )?;
    Ok(stdout
        .split_whitespace()
        .skip(1)
        .map(str::to_owned)
        .collect())
}

/// The full id of the commit `text` names, or `NotFound`.
pub fn resolve(git: &Git, dir: &Path, text: &str) -> Result<String, GitError> {
    find(git, dir, text)?
        .ok_or_else(|| GitError::new(GitErrorKind::NotFound, format!("no commit is named {text}")))
}

/// The full id of the commit `text` names, when `text` is 4 to 64 hex
/// characters that are a full id or a unique prefix of one. An unknown or
/// ambiguous prefix finds nothing.
pub fn find(git: &Git, dir: &Path, text: &str) -> Result<Option<String>, GitError> {
    if !is_sha_like(text) {
        return Ok(None);
    }
    let prefix = text.to_ascii_lowercase();
    let Some(sha) = verify(git, dir, &format!("{prefix}^{{commit}}"))? else {
        return Ok(None);
    };
    // A branch or tag may be named like hex (`cafe`), and git reads a ref
    // before a short id: only an id that starts with the text counts.
    Ok(sha.starts_with(&prefix).then_some(sha))
}

/// What `rev-parse --verify -q <revision>` resolves to, `None` when it
/// resolves to nothing.
pub fn verify(git: &Git, dir: &Path, revision: &str) -> Result<Option<String>, GitError> {
    let output = git.output(dir, ["rev-parse", "--verify", "-q", revision], Reach::Local)?;
    if output.success {
        return Ok(Some(output.stdout.trim().to_owned()));
    }
    // `-q` silences an unknown or ambiguous revision: what stderr still says
    // is about the repository itself, which is a failure, not an answer.
    if output.stderr.trim().is_empty() {
        return Ok(None);
    }
    Err(GitError::new(
        classify_stderr(&output.stderr),
        format!("git could not read {revision}"),
    )
    .with_details(output.stderr))
}

/// Whether `text` could be a commit id or an abbreviation of one.
pub fn is_sha_like(text: &str) -> bool {
    (MIN_SHA_LENGTH..=MAX_SHA_LENGTH).contains(&text.len())
        && text.bytes().all(|byte| byte.is_ascii_hexdigit())
}

fn parse_summaries(stdout: &str) -> Result<Vec<CommitSummary>, GitError> {
    records(stdout)?
        .into_iter()
        .map(|record| {
            let (header, subject) = parse_record(record)?;
            Ok(CommitSummary {
                sha: header.sha,
                parents: header.parents,
                author: header.author,
                committer: header.committer,
                subject: subject.to_owned(),
            })
        })
        .collect()
}

fn parse_detail(stdout: &str) -> Result<(Header, String), GitError> {
    let record = records(stdout)?
        .into_iter()
        .next()
        .ok_or_else(|| GitError::new(GitErrorKind::NotFound, "git printed no commit"))?;
    let (header, message) = parse_record(record)?;
    Ok((header, message.trim_end_matches('\n').to_owned()))
}

/// The NUL-separated fields of `git log -z`, checked to make whole records.
fn records(stdout: &str) -> Result<Vec<[&str; RECORD_FIELDS]>, GitError> {
    // Every record ends with a NUL, which is a terminator, not a separator
    // before an empty field.
    let fields: Vec<&str> = stdout.split_terminator('\0').collect();
    let (records, rest) = fields.as_chunks::<RECORD_FIELDS>();
    if !rest.is_empty() {
        return Err(malformed("a log record has the wrong number of fields"));
    }
    Ok(records.to_vec())
}

/// The header of one record, and its last field (subject or message).
fn parse_record(record: [&str; RECORD_FIELDS]) -> Result<(Header, &str), GitError> {
    let [
        sha,
        parents,
        author_name,
        author_email,
        author_date,
        committer_name,
        committer_email,
        committer_date,
        text,
    ] = record;
    let header = Header {
        sha: sha.to_owned(),
        parents: parents.split_whitespace().map(str::to_owned).collect(),
        author: signature(author_name, author_email, author_date)?,
        committer: signature(committer_name, committer_email, committer_date)?,
    };
    Ok((header, text))
}

fn signature(name: &str, email: &str, date: &str) -> Result<Signature, GitError> {
    let date = date
        .parse()
        .map_err(|_| malformed(&format!("{date} is not a unix date")))?;
    Ok(Signature {
        name: name.to_owned(),
        email: email.to_owned(),
        date,
    })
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

    use super::super::testing::{git_at, git_in};
    use super::*;

    const ROOT: &str = "1111111111111111111111111111111111111111";
    const LEFT: &str = "2222222222222222222222222222222222222222";
    const RIGHT: &str = "3333333333333333333333333333333333333333";
    const THIRD: &str = "4444444444444444444444444444444444444444";
    const MERGE: &str = "5555555555555555555555555555555555555555";

    fn record(sha: &str, parents: &str, text: &str) -> String {
        format!(
            "{sha}\0{parents}\0Ada\0ada@example.com\01700000000\0Bob\0bob@example.com\01700000100\0{text}\0"
        )
    }

    #[test]
    fn parses_log_records_with_their_parents() {
        let stdout = [
            record(MERGE, &format!("{LEFT} {RIGHT} {THIRD}"), "octopus"),
            record(LEFT, &format!("{ROOT} {RIGHT}"), "merge"),
            record(ROOT, "", "root"),
        ]
        .concat();

        let commits = parse_summaries(&stdout).unwrap();

        assert_eq!(commits.len(), 3);
        assert_eq!(commits[0].parents, [LEFT, RIGHT, THIRD]);
        assert_eq!(commits[1].parents, [ROOT, RIGHT]);
        assert!(commits[2].parents.is_empty());
        assert_eq!(
            commits[2],
            CommitSummary {
                sha: ROOT.to_owned(),
                parents: Vec::new(),
                author: Signature {
                    name: "Ada".to_owned(),
                    email: "ada@example.com".to_owned(),
                    date: 1_700_000_000,
                },
                committer: Signature {
                    name: "Bob".to_owned(),
                    email: "bob@example.com".to_owned(),
                    date: 1_700_000_100,
                },
                subject: "root".to_owned(),
            }
        );
    }

    #[test]
    fn keeps_tabs_and_unicode_in_a_subject() {
        let stdout = record(ROOT, "", "fix:\tcafé ☕ 日本");

        let commits = parse_summaries(&stdout).unwrap();

        assert_eq!(commits[0].subject, "fix:\tcafé ☕ 日本");
    }

    #[test]
    fn parses_an_empty_subject() {
        let stdout = [record(LEFT, ROOT, ""), record(ROOT, "", "root")].concat();

        let commits = parse_summaries(&stdout).unwrap();

        assert_eq!(commits[0].subject, "");
        assert_eq!(commits[1].sha, ROOT);
    }

    #[test]
    fn parses_an_empty_log() {
        assert!(parse_summaries("").unwrap().is_empty());
    }

    #[test]
    fn refuses_a_record_with_missing_fields() {
        let error = parse_summaries(&format!("{ROOT}\0\0Ada\0")).unwrap_err();

        assert_eq!(error.kind, GitErrorKind::Failed);
    }

    #[test]
    fn refuses_a_date_that_is_not_a_number() {
        let stdout = record(ROOT, "", "x").replace("1700000000", "yesterday");

        assert_eq!(
            parse_summaries(&stdout).unwrap_err().kind,
            GitErrorKind::Failed
        );
    }

    #[test]
    fn parses_a_detail_message_without_its_trailing_newlines() {
        let stdout = record(ROOT, "", "subject\n\nbody line\n\n");

        let (header, message) = parse_detail(&stdout).unwrap();

        assert_eq!(header.sha, ROOT);
        assert_eq!(message, "subject\n\nbody line");
    }

    #[test]
    fn reads_four_to_sixty_four_hex_characters_as_sha_like() {
        assert!(is_sha_like("abcd"));
        assert!(is_sha_like("ABCDEF0123"));
        assert!(is_sha_like(&"a".repeat(64)));
        assert!(!is_sha_like("abc"));
        assert!(!is_sha_like(&"a".repeat(65)));
        assert!(!is_sha_like("abcg"));
        assert!(!is_sha_like("-abc"));
        assert!(!is_sha_like("HEAD"));
    }

    // Integration: real git in temporary folders.

    fn git() -> Git {
        Git::locate().unwrap()
    }

    fn head(dir: &Path) -> String {
        git_in(dir, &["rev-parse", "HEAD"]).trim().to_owned()
    }

    #[test]
    fn reads_a_root_commit_with_its_files() {
        let dir = tempfile::tempdir().unwrap();
        git_in(dir.path(), &["init", "-q"]);
        fs::write(dir.path().join("a.txt"), "one\ntwo\n").unwrap();
        git_in(dir.path(), &["add", "."]);
        git_at(
            dir.path(),
            1_700_000_000,
            &["commit", "-q", "-m", "first\n\nthe body\n"],
        );
        let sha = head(dir.path());

        let detail = detail(&git(), dir.path(), &sha[..7]).unwrap();

        assert_eq!(detail.sha, sha);
        assert!(detail.parents.is_empty());
        assert_eq!(detail.message, "first\n\nthe body");
        assert_eq!(detail.author.name, "GitZourite Test");
        assert_eq!(detail.author.date, 1_700_000_000);
        assert_eq!(detail.files.len(), 1);
        assert_eq!(detail.files[0].path, "a.txt");
        assert_eq!(detail.files[0].additions, Some(2));
    }

    #[test]
    fn reads_a_merge_commit_against_its_first_parent() {
        let dir = tempfile::tempdir().unwrap();
        git_in(dir.path(), &["init", "-q"]);
        git_at(
            dir.path(),
            1_700_000_000,
            &["commit", "-q", "--allow-empty", "-m", "root"],
        );
        git_in(dir.path(), &["checkout", "-q", "-b", "side"]);
        fs::write(dir.path().join("side.txt"), "side\n").unwrap();
        git_in(dir.path(), &["add", "."]);
        git_at(dir.path(), 1_700_000_100, &["commit", "-q", "-m", "side"]);
        let side = head(dir.path());
        git_in(dir.path(), &["checkout", "-q", "main"]);
        fs::write(dir.path().join("main.txt"), "main\n").unwrap();
        git_in(dir.path(), &["add", "."]);
        git_at(dir.path(), 1_700_000_200, &["commit", "-q", "-m", "main"]);
        let main = head(dir.path());
        git_at(
            dir.path(),
            1_700_000_300,
            &["merge", "-q", "--no-ff", "-m", "merge", "side"],
        );

        let detail = detail(&git(), dir.path(), &head(dir.path())).unwrap();

        assert_eq!(detail.parents, [main, side]);
        let paths: Vec<&str> = detail.files.iter().map(|file| file.path.as_str()).collect();
        assert_eq!(paths, ["side.txt"]);
    }

    #[test]
    fn finds_a_unique_prefix_in_any_case() {
        let dir = tempfile::tempdir().unwrap();
        git_in(dir.path(), &["init", "-q"]);
        git_in(dir.path(), &["commit", "-q", "--allow-empty", "-m", "x"]);
        let sha = head(dir.path());

        let found = find(&git(), dir.path(), &sha[..8].to_ascii_uppercase()).unwrap();

        assert_eq!(found, Some(sha));
    }

    #[test]
    fn reports_an_unknown_or_malformed_sha_as_not_found() {
        let dir = tempfile::tempdir().unwrap();
        git_in(dir.path(), &["init", "-q"]);
        git_in(dir.path(), &["commit", "-q", "--allow-empty", "-m", "x"]);

        let unknown = detail(&git(), dir.path(), &"0".repeat(40)).unwrap_err();
        let malformed = detail(&git(), dir.path(), "HEAD").unwrap_err();
        let option = detail(&git(), dir.path(), "--all").unwrap_err();

        assert_eq!(unknown.kind, GitErrorKind::NotFound);
        assert_eq!(malformed.kind, GitErrorKind::NotFound);
        assert_eq!(option.kind, GitErrorKind::NotFound);
    }

    #[test]
    fn ignores_a_branch_named_like_hex() {
        let dir = tempfile::tempdir().unwrap();
        git_in(dir.path(), &["init", "-q"]);
        git_in(dir.path(), &["commit", "-q", "--allow-empty", "-m", "x"]);
        let sha = head(dir.path());
        let name = if sha.starts_with("cafe") {
            "beef"
        } else {
            "cafe"
        };
        git_in(dir.path(), &["branch", name]);

        assert_eq!(find(&git(), dir.path(), name).unwrap(), None);
    }

    #[test]
    fn reports_a_folder_outside_any_repository() {
        let dir = tempfile::tempdir().unwrap();

        let error = find(&git(), dir.path(), "abcd").unwrap_err();

        assert_eq!(error.kind, GitErrorKind::NotARepository);
    }
}

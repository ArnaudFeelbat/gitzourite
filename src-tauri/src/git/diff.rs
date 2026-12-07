use std::path::Path;

use serde::{Deserialize, Serialize};

use super::commit;
use super::error::{GitError, GitErrorKind, classify_stderr};
use super::runner::{Git, Reach};

/// The most lines a diff shows across its hunks. Rendering more freezes the
/// window for a diff nobody reads line by line (a generated file, a dump).
const MAX_DIFF_LINES: usize = 5000;
/// The most bytes of line content a diff shows, for the same reason: a few
/// minified lines can weigh megabytes.
const MAX_DIFF_BYTES: usize = 1024 * 1024;

/// The file of a commit whose diff is asked for, as the commit's changed
/// files name it.
#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DiffTarget {
    pub path: String,
    /// The path before a rename or a copy, so git pairs the two.
    pub old_path: Option<String>,
}

/// A file's changes in a commit.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(tag = "kind", rename_all = "kebab-case")]
pub enum FileDiff {
    /// Git found the content binary and shows no lines.
    Binary {},
    /// No hunk at all is an empty diff: a pure rename, a mode change, an
    /// empty new file. `truncated` says lines were left out past the caps.
    Text { hunks: Vec<Hunk>, truncated: bool },
}

/// A run of changed lines and the context around them.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Hunk {
    /// The whole `@@ -1,3 +1,4 @@ fn name` line.
    pub header: String,
    pub old_start: u32,
    pub old_lines: u32,
    pub new_start: u32,
    pub new_lines: u32,
    pub lines: Vec<DiffLine>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum LineKind {
    Context,
    Addition,
    Deletion,
}

/// One line of a hunk.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DiffLine {
    pub kind: LineKind,
    /// The line without its leading ` `, `+` or `-`.
    pub content: String,
    /// The line's number before the commit; `None` for an addition.
    pub old_number: Option<u32>,
    /// The line's number after the commit; `None` for a deletion.
    pub new_number: Option<u32>,
    /// The file ends on this line without a final newline.
    pub no_newline: bool,
}

/// How much of a diff is kept.
#[derive(Debug, Clone, Copy)]
struct Limits {
    lines: usize,
    bytes: usize,
}

const LIMITS: Limits = Limits {
    lines: MAX_DIFF_LINES,
    bytes: MAX_DIFF_BYTES,
};

/// The diff of one file in commit `text` against the commit's first parent,
/// or against the empty tree for a root commit.
pub fn read(git: &Git, dir: &Path, text: &str, target: &DiffTarget) -> Result<FileDiff, GitError> {
    let sha = commit::resolve(git, dir, text)?;
    let base = match commit::first_parent(git, dir, &sha)? {
        Some(parent) => parent,
        None => empty_tree(git, dir)?,
    };
    read_between(git, dir, &base, &sha, target)
}

/// The diff of one file from the tree-ish `base` to the commit `sha`, both
/// full ids the caller resolved.
pub fn read_between(
    git: &Git,
    dir: &Path,
    base: &str,
    sha: &str,
    target: &DiffTarget,
) -> Result<FileDiff, GitError> {
    // The user's diff tools and filters would print something else than a
    // diff, or one of another content than the commit's.
    let mut args = vec![
        "diff",
        "--no-color",
        "--no-ext-diff",
        "--no-textconv",
        "-M",
        "-C",
        base,
        sha,
        "--",
    ];
    if let Some(old_path) = &target.old_path {
        args.push(old_path);
    }
    args.push(&target.path);
    // A file's content is printed as stored, in whatever encoding it has.
    parse_diff(&git.run_lossy(dir, args, Reach::Local)?, LIMITS)
}

/// Which side of the working copy a file's diff is read from.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum WorkingSide {
    /// The index against HEAD: what the next commit holds.
    Staged,
    /// The work tree against the index.
    Unstaged,
    /// A file git does not track, shown whole as new.
    Untracked,
}

/// A file of the working copy whose diff is asked for.
#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkingDiffTarget {
    pub path: String,
    /// The path before a staged rename or copy, so git pairs the two.
    pub old_path: Option<String>,
    pub side: WorkingSide,
}

/// The diff of one file of the working copy, on the side asked for. On a
/// branch with no commit yet, the staged side is compared with nothing.
pub fn read_working(
    git: &Git,
    dir: &Path,
    target: &WorkingDiffTarget,
) -> Result<FileDiff, GitError> {
    let mut args = vec!["diff", "--no-color", "--no-ext-diff", "--no-textconv"];
    match target.side {
        WorkingSide::Staged => args.extend(["--cached", "-M", "-C", "--"]),
        WorkingSide::Unstaged => args.push("--"),
        WorkingSide::Untracked => return read_untracked(git, dir, &target.path),
    }
    if let Some(old_path) = &target.old_path {
        args.push(old_path);
    }
    args.push(&target.path);
    parse_diff(&git.run_lossy(dir, args, Reach::Local)?, LIMITS)
}

/// An untracked file against nothing. `--no-index` exits 1 when the two
/// differ, which they always do here: only a message on stderr is a
/// failure.
fn read_untracked(git: &Git, dir: &Path, path: &str) -> Result<FileDiff, GitError> {
    let output = git.output_lossy(
        dir,
        [
            "diff",
            "--no-index",
            "--no-color",
            "--no-ext-diff",
            "--no-textconv",
            "--",
            "/dev/null",
            path,
        ],
        Reach::Local,
    )?;
    if !output.success && !output.stderr.trim().is_empty() {
        return Err(GitError::new(
            classify_stderr(&output.stderr),
            format!("git could not read the untracked file {path}"),
        )
        .with_details(output.stderr));
    }
    parse_diff(&output.stdout, LIMITS)
}

/// The id of the empty tree in this repository's hash (sha-1 or sha-256),
/// which a root commit is compared against. Hashing nothing as a tree
/// computes it without writing anything.
pub fn empty_tree(git: &Git, dir: &Path) -> Result<String, GitError> {
    let stdout = git.run(dir, ["hash-object", "-t", "tree", "--stdin"], Reach::Local)?;
    Ok(stdout.trim().to_owned())
}

/// Where the hunk being read stands.
struct Cursor {
    old_left: u32,
    new_left: u32,
    old_next: u32,
    new_next: u32,
}

/// The hunks of a one-file `git diff`. Header lines (`diff --git`, `index`,
/// modes, similarity, `---`/`+++`) are skipped. Each hunk's header counts
/// say how many lines belong to it, so a deleted line that reads `--- x` is
/// never taken for a header.
fn parse_diff(stdout: &str, limits: Limits) -> Result<FileDiff, GitError> {
    let mut hunks: Vec<Hunk> = Vec::new();
    let mut cursor: Option<Cursor> = None;
    let mut kept_lines = 0;
    let mut kept_bytes = 0;
    let text = stdout.strip_suffix('\n').unwrap_or(stdout);
    for line in text.split('\n') {
        // A marker follows the line it is about, inside a hunk or after it.
        if line.starts_with('\\') {
            if let Some(last) = hunks.last_mut().and_then(|hunk| hunk.lines.last_mut()) {
                last.no_newline = true;
            }
            continue;
        }
        let Some(position) = cursor
            .as_mut()
            .filter(|position| position.old_left > 0 || position.new_left > 0)
        else {
            if line.starts_with("@@ ") {
                let hunk = parse_hunk_header(line)?;
                cursor = Some(Cursor {
                    old_left: hunk.old_lines,
                    new_left: hunk.new_lines,
                    old_next: hunk.old_start,
                    new_next: hunk.new_start,
                });
                hunks.push(hunk);
            } else if hunks.is_empty() && line.starts_with("Binary files ") {
                return Ok(FileDiff::Binary {});
            }
            continue;
        };
        let diff_line = take_line(line, position)?;
        if kept_lines >= limits.lines || kept_bytes + diff_line.content.len() > limits.bytes {
            return Ok(FileDiff::Text {
                hunks,
                truncated: true,
            });
        }
        kept_lines += 1;
        kept_bytes += diff_line.content.len();
        if let Some(hunk) = hunks.last_mut() {
            hunk.lines.push(diff_line);
        }
    }
    Ok(FileDiff::Text {
        hunks,
        truncated: false,
    })
}

/// One line of a hunk's body, numbered from the cursor, which it advances.
fn take_line(line: &str, position: &mut Cursor) -> Result<DiffLine, GitError> {
    let (kind, content) = match line.chars().next() {
        Some('+') => (LineKind::Addition, &line[1..]),
        Some('-') => (LineKind::Deletion, &line[1..]),
        Some(' ') => (LineKind::Context, &line[1..]),
        // `diff.suppressBlankEmpty` prints a blank context line as nothing.
        None => (LineKind::Context, ""),
        Some(_) => return Err(malformed("a hunk holds a line with no marker")),
    };
    let old_number = (kind != LineKind::Addition).then(|| {
        let number = position.old_next;
        position.old_next += 1;
        position.old_left = position.old_left.saturating_sub(1);
        number
    });
    let new_number = (kind != LineKind::Deletion).then(|| {
        let number = position.new_next;
        position.new_next += 1;
        position.new_left = position.new_left.saturating_sub(1);
        number
    });
    Ok(DiffLine {
        kind,
        content: content.to_owned(),
        old_number,
        new_number,
        no_newline: false,
    })
}

/// `@@ -<start>[,<count>] +<start>[,<count>] @@ <section>`, a missing
/// count meaning one line.
fn parse_hunk_header(line: &str) -> Result<Hunk, GitError> {
    let ranges = line
        .strip_prefix("@@ -")
        .and_then(|rest| rest.split_once(" @@"))
        .and_then(|(ranges, _)| ranges.split_once(" +"))
        .ok_or_else(|| malformed(&format!("{line} is not a hunk header")))?;
    let (old_start, old_lines) = parse_range(ranges.0, line)?;
    let (new_start, new_lines) = parse_range(ranges.1, line)?;
    Ok(Hunk {
        header: line.to_owned(),
        old_start,
        old_lines,
        new_start,
        new_lines,
        lines: Vec::new(),
    })
}

fn parse_range(range: &str, line: &str) -> Result<(u32, u32), GitError> {
    let (start, count) = range.split_once(',').unwrap_or((range, "1"));
    match (start.parse(), count.parse()) {
        (Ok(start), Ok(count)) => Ok((start, count)),
        _ => Err(malformed(&format!("{line} is not a hunk header"))),
    }
}

fn malformed(reason: &str) -> GitError {
    GitError::new(
        GitErrorKind::Failed,
        format!("git diff printed something unexpected: {reason}"),
    )
}

#[cfg(test)]
mod tests {
    use std::fs;

    use super::super::testing::{git_at, git_in};
    use super::*;

    const HEADER: &str = "diff --git a/src/a.rs b/src/a.rs\n\
                          index 83db48f..bf269f4 100644\n\
                          --- a/src/a.rs\n\
                          +++ b/src/a.rs\n";

    fn line(
        kind: LineKind,
        content: &str,
        old_number: Option<u32>,
        new_number: Option<u32>,
    ) -> DiffLine {
        DiffLine {
            kind,
            content: content.to_owned(),
            old_number,
            new_number,
            no_newline: false,
        }
    }

    fn hunks_of(diff: FileDiff) -> (Vec<Hunk>, bool) {
        match diff {
            FileDiff::Text { hunks, truncated } => (hunks, truncated),
            FileDiff::Binary {} => panic!("expected a text diff"),
        }
    }

    #[test]
    fn parses_hunks_with_their_numbers() {
        let stdout = format!(
            "{HEADER}@@ -1,4 +1,3 @@ fn main() {{\n keep\n-old\n+new\n--- not a header\n tail\n@@ -10 +10,2 @@\n ten\n+eleven\n"
        );

        let (hunks, truncated) = hunks_of(parse_diff(&stdout, LIMITS).unwrap());

        assert!(!truncated);
        assert_eq!(hunks.len(), 2);
        assert_eq!(hunks[0].header, "@@ -1,4 +1,3 @@ fn main() {");
        assert_eq!(
            hunks[0].lines,
            [
                line(LineKind::Context, "keep", Some(1), Some(1)),
                line(LineKind::Deletion, "old", Some(2), None),
                line(LineKind::Addition, "new", None, Some(2)),
                line(LineKind::Deletion, "-- not a header", Some(3), None),
                line(LineKind::Context, "tail", Some(4), Some(3)),
            ]
        );
        assert_eq!(
            (
                hunks[1].old_start,
                hunks[1].old_lines,
                hunks[1].new_start,
                hunks[1].new_lines
            ),
            (10, 1, 10, 2)
        );
        assert_eq!(
            hunks[1].lines,
            [
                line(LineKind::Context, "ten", Some(10), Some(10)),
                line(LineKind::Addition, "eleven", None, Some(11)),
            ]
        );
    }

    #[test]
    fn defaults_missing_counts_to_one() {
        let hunk = parse_hunk_header("@@ -1 +1 @@").unwrap();

        assert_eq!(
            (
                hunk.old_start,
                hunk.old_lines,
                hunk.new_start,
                hunk.new_lines
            ),
            (1, 1, 1, 1)
        );
    }

    #[test]
    fn refuses_a_malformed_hunk_header() {
        assert_eq!(
            parse_hunk_header("@@ -x +1 @@").unwrap_err().kind,
            GitErrorKind::Failed
        );
    }

    #[test]
    fn marks_the_line_before_a_no_newline_marker() {
        let stdout = format!(
            "{HEADER}@@ -1 +1 @@\n-old\n\\ No newline at end of file\n+new\n\\ No newline at end of file\n"
        );

        let (hunks, _) = hunks_of(parse_diff(&stdout, LIMITS).unwrap());

        assert!(hunks[0].lines.iter().all(|line| line.no_newline));
        assert_eq!(hunks[0].lines.len(), 2);
    }

    #[test]
    fn reads_an_empty_line_as_a_blank_context_line() {
        let stdout = format!("{HEADER}@@ -1,3 +1,3 @@\n a\n\n-b\n+c\n");

        let (hunks, _) = hunks_of(parse_diff(&stdout, LIMITS).unwrap());

        assert_eq!(
            hunks[0].lines[1],
            line(LineKind::Context, "", Some(2), Some(2))
        );
    }

    #[test]
    fn keeps_a_carriage_return_in_the_content() {
        let stdout = format!("{HEADER}@@ -1 +1 @@\n-a\r\n+b\r\n");

        let (hunks, _) = hunks_of(parse_diff(&stdout, LIMITS).unwrap());

        assert_eq!(hunks[0].lines[0].content, "a\r");
    }

    #[test]
    fn reads_a_binary_file() {
        let stdout = "diff --git a/p.png b/p.png\nindex 1..2 100644\nBinary files a/p.png and b/p.png differ\n";

        assert_eq!(parse_diff(stdout, LIMITS).unwrap(), FileDiff::Binary {});
    }

    #[test]
    fn reads_a_diff_with_no_hunk_as_empty_text() {
        let stdout = "diff --git a/a b/b\nsimilarity index 100%\nrename from a\nrename to b\n";

        assert_eq!(
            parse_diff(stdout, LIMITS).unwrap(),
            FileDiff::Text {
                hunks: Vec::new(),
                truncated: false
            }
        );
        assert_eq!(
            parse_diff("", LIMITS).unwrap(),
            FileDiff::Text {
                hunks: Vec::new(),
                truncated: false
            }
        );
    }

    #[test]
    fn truncates_past_the_line_cap() {
        let stdout = format!("{HEADER}@@ -0,0 +1,3 @@\n+a\n+b\n+c\n");

        let (hunks, truncated) = hunks_of(
            parse_diff(
                &stdout,
                Limits {
                    lines: 2,
                    bytes: MAX_DIFF_BYTES,
                },
            )
            .unwrap(),
        );

        assert!(truncated);
        assert_eq!(hunks[0].lines.len(), 2);
    }

    #[test]
    fn truncates_past_the_byte_cap() {
        let stdout = format!("{HEADER}@@ -0,0 +1,3 @@\n+aaaa\n+bbbb\n+cccc\n");

        let (hunks, truncated) = hunks_of(
            parse_diff(
                &stdout,
                Limits {
                    lines: MAX_DIFF_LINES,
                    bytes: 9,
                },
            )
            .unwrap(),
        );

        assert!(truncated);
        assert_eq!(hunks[0].lines.len(), 2);
    }

    #[test]
    fn refuses_a_hunk_line_with_no_marker() {
        let stdout = format!("{HEADER}@@ -1 +1 @@\n?what\n");

        assert_eq!(
            parse_diff(&stdout, LIMITS).unwrap_err().kind,
            GitErrorKind::Failed
        );
    }

    #[test]
    fn serializes_both_kinds_as_tagged_unions() {
        let text = FileDiff::Text {
            hunks: vec![Hunk {
                header: "@@ -1 +1 @@".to_owned(),
                old_start: 1,
                old_lines: 1,
                new_start: 1,
                new_lines: 1,
                lines: vec![line(LineKind::Addition, "x", None, Some(1))],
            }],
            truncated: false,
        };

        assert_eq!(
            serde_json::to_value(FileDiff::Binary {}).unwrap(),
            serde_json::json!({ "kind": "binary" })
        );
        assert_eq!(
            serde_json::to_value(text).unwrap(),
            serde_json::json!({
                "kind": "text",
                "truncated": false,
                "hunks": [{
                    "header": "@@ -1 +1 @@",
                    "oldStart": 1,
                    "oldLines": 1,
                    "newStart": 1,
                    "newLines": 1,
                    "lines": [{
                        "kind": "addition",
                        "content": "x",
                        "oldNumber": null,
                        "newNumber": 1,
                        "noNewline": false,
                    }],
                }],
            })
        );
    }

    #[test]
    fn deserializes_a_target_with_or_without_its_old_path() {
        let renamed: DiffTarget =
            serde_json::from_value(serde_json::json!({ "path": "b", "oldPath": "a" })).unwrap();
        let modified: DiffTarget =
            serde_json::from_value(serde_json::json!({ "path": "b", "oldPath": null })).unwrap();

        assert_eq!(renamed.old_path.as_deref(), Some("a"));
        assert_eq!(modified.old_path, None);
    }

    // Integration: real git in temporary folders.

    fn git() -> Git {
        Git::locate().unwrap()
    }

    fn commit_all(dir: &Path, timestamp: i64, message: &str) -> String {
        git_in(dir, &["add", "-A"]);
        git_at(dir, timestamp, &["commit", "-q", "-m", message]);
        git_in(dir, &["rev-parse", "HEAD"]).trim().to_owned()
    }

    fn target(path: &str, old_path: Option<&str>) -> DiffTarget {
        DiffTarget {
            path: path.to_owned(),
            old_path: old_path.map(str::to_owned),
        }
    }

    #[test]
    fn diffs_a_root_commit_against_the_empty_tree() {
        let dir = tempfile::tempdir().unwrap();
        git_in(dir.path(), &["init", "-q"]);
        fs::write(dir.path().join("a.txt"), "one\ntwo").unwrap();
        let sha = commit_all(dir.path(), 1_700_000_000, "first");

        let (hunks, truncated) =
            hunks_of(read(&git(), dir.path(), &sha, &target("a.txt", None)).unwrap());

        assert!(!truncated);
        assert_eq!(hunks[0].header, "@@ -0,0 +1,2 @@");
        assert_eq!(
            hunks[0].lines,
            [
                line(LineKind::Addition, "one", None, Some(1)),
                DiffLine {
                    no_newline: true,
                    ..line(LineKind::Addition, "two", None, Some(2))
                },
            ]
        );
    }

    #[test]
    fn diffs_a_root_commit_in_a_sha256_repository() {
        let dir = tempfile::tempdir().unwrap();
        git_in(dir.path(), &["init", "-q", "--object-format=sha256"]);
        fs::write(dir.path().join("a.txt"), "one\n").unwrap();
        let sha = commit_all(dir.path(), 1_700_000_000, "first");

        let (hunks, _) = hunks_of(read(&git(), dir.path(), &sha, &target("a.txt", None)).unwrap());

        assert_eq!(
            hunks[0].lines,
            [line(LineKind::Addition, "one", None, Some(1))]
        );
    }

    #[test]
    fn diffs_a_renamed_file_against_its_old_path() {
        let dir = tempfile::tempdir().unwrap();
        git_in(dir.path(), &["init", "-q"]);
        let body = "a stable line\n".repeat(20);
        fs::write(dir.path().join("before.txt"), &body).unwrap();
        commit_all(dir.path(), 1_700_000_000, "first");
        fs::remove_file(dir.path().join("before.txt")).unwrap();
        fs::write(dir.path().join("after.txt"), format!("{body}one more\n")).unwrap();
        let sha = commit_all(dir.path(), 1_700_000_100, "rename");

        let (hunks, _) = hunks_of(
            read(
                &git(),
                dir.path(),
                &sha,
                &target("after.txt", Some("before.txt")),
            )
            .unwrap(),
        );

        // Only the added line: the rest of the file moved, unchanged.
        let changed: Vec<&DiffLine> = hunks
            .iter()
            .flat_map(|hunk| &hunk.lines)
            .filter(|line| line.kind != LineKind::Context)
            .collect();
        assert_eq!(
            changed,
            [&line(LineKind::Addition, "one more", None, Some(21))]
        );
    }

    #[test]
    fn diffs_a_binary_file_and_awkward_paths() {
        let dir = tempfile::tempdir().unwrap();
        git_in(dir.path(), &["init", "-q"]);
        fs::write(dir.path().join("pixel.bin"), [0_u8, 1, 2]).unwrap();
        let awkward = ":(top)é *.c\nline";
        fs::write(dir.path().join(awkward), "x\n").unwrap();
        fs::write(dir.path().join("other.c"), "not me\n").unwrap();
        let sha = commit_all(dir.path(), 1_700_000_000, "first");

        let binary = read(&git(), dir.path(), &sha, &target("pixel.bin", None)).unwrap();
        let (hunks, _) = hunks_of(read(&git(), dir.path(), &sha, &target(awkward, None)).unwrap());

        assert_eq!(binary, FileDiff::Binary {});
        assert_eq!(hunks.len(), 1);
        assert_eq!(
            hunks[0].lines,
            [line(LineKind::Addition, "x", None, Some(1))]
        );
    }

    #[test]
    fn reads_a_latin1_file_lossily() {
        let dir = tempfile::tempdir().unwrap();
        git_in(dir.path(), &["init", "-q"]);
        fs::write(dir.path().join("old.txt"), b"caf\xe9\n").unwrap();
        let sha = commit_all(dir.path(), 1_700_000_000, "first");

        let (hunks, _) =
            hunks_of(read(&git(), dir.path(), &sha, &target("old.txt", None)).unwrap());

        assert_eq!(hunks[0].lines[0].content, "caf\u{fffd}");
    }

    #[test]
    fn reports_an_unknown_commit_as_not_found() {
        let dir = tempfile::tempdir().unwrap();
        git_in(dir.path(), &["init", "-q"]);
        git_in(dir.path(), &["commit", "-q", "--allow-empty", "-m", "x"]);

        let error = read(&git(), dir.path(), "deadbeef", &target("a", None)).unwrap_err();

        assert_eq!(error.kind, GitErrorKind::NotFound);
    }

    fn working(path: &str, old_path: Option<&str>, side: WorkingSide) -> WorkingDiffTarget {
        WorkingDiffTarget {
            path: path.to_owned(),
            old_path: old_path.map(str::to_owned),
            side,
        }
    }

    #[test]
    fn diffs_the_staged_and_the_unstaged_side_of_a_file() {
        let dir = tempfile::tempdir().unwrap();
        git_in(dir.path(), &["init", "-q"]);
        fs::write(dir.path().join("a b.txt"), "one\n").unwrap();
        commit_all(dir.path(), 1_700_000_000, "first");
        fs::write(dir.path().join("a b.txt"), "one\ntwo\n").unwrap();
        git_in(dir.path(), &["add", "--", "a b.txt"]);
        fs::write(dir.path().join("a b.txt"), "one\ntwo\nthree\n").unwrap();

        let (staged, _) = hunks_of(
            read_working(
                &git(),
                dir.path(),
                &working("a b.txt", None, WorkingSide::Staged),
            )
            .unwrap(),
        );
        let (unstaged, _) = hunks_of(
            read_working(
                &git(),
                dir.path(),
                &working("a b.txt", None, WorkingSide::Unstaged),
            )
            .unwrap(),
        );

        let added = |hunks: &[Hunk]| -> Vec<String> {
            hunks
                .iter()
                .flat_map(|hunk| &hunk.lines)
                .filter(|line| line.kind == LineKind::Addition)
                .map(|line| line.content.clone())
                .collect()
        };
        assert_eq!(added(&staged), ["two"]);
        assert_eq!(added(&unstaged), ["three"]);
    }

    #[test]
    fn diffs_a_staged_rename_against_its_old_path() {
        let dir = tempfile::tempdir().unwrap();
        git_in(dir.path(), &["init", "-q"]);
        let body = "a stable line\n".repeat(20);
        fs::write(dir.path().join("before.txt"), &body).unwrap();
        commit_all(dir.path(), 1_700_000_000, "first");
        git_in(dir.path(), &["mv", "before.txt", "after.txt"]);

        let diff = read_working(
            &git(),
            dir.path(),
            &working("after.txt", Some("before.txt"), WorkingSide::Staged),
        )
        .unwrap();

        assert_eq!(
            diff,
            FileDiff::Text {
                hunks: vec![],
                truncated: false
            }
        );
    }

    #[test]
    fn diffs_a_staged_file_in_a_repository_with_no_commit() {
        let dir = tempfile::tempdir().unwrap();
        git_in(dir.path(), &["init", "-q"]);
        fs::write(dir.path().join("new.txt"), "x\n").unwrap();
        git_in(dir.path(), &["add", "new.txt"]);

        let (hunks, _) = hunks_of(
            read_working(
                &git(),
                dir.path(),
                &working("new.txt", None, WorkingSide::Staged),
            )
            .unwrap(),
        );

        assert_eq!(
            hunks[0].lines,
            [line(LineKind::Addition, "x", None, Some(1))]
        );
    }

    #[test]
    fn diffs_an_untracked_file_as_new_whatever_its_name() {
        let dir = tempfile::tempdir().unwrap();
        git_in(dir.path(), &["init", "-q"]);
        let awkward = "-n été\nnext";
        fs::write(dir.path().join(awkward), "first\nsecond").unwrap();
        fs::write(dir.path().join("pixel.bin"), [0_u8, 1, 2]).unwrap();

        let (hunks, _) = hunks_of(
            read_working(
                &git(),
                dir.path(),
                &working(awkward, None, WorkingSide::Untracked),
            )
            .unwrap(),
        );
        let binary = read_working(
            &git(),
            dir.path(),
            &working("pixel.bin", None, WorkingSide::Untracked),
        )
        .unwrap();

        assert_eq!(hunks[0].header, "@@ -0,0 +1,2 @@");
        assert_eq!(
            hunks[0].lines,
            [
                line(LineKind::Addition, "first", None, Some(1)),
                DiffLine {
                    no_newline: true,
                    ..line(LineKind::Addition, "second", None, Some(2))
                },
            ]
        );
        assert_eq!(binary, FileDiff::Binary {});
    }

    #[test]
    fn reports_an_untracked_file_that_is_gone() {
        let dir = tempfile::tempdir().unwrap();
        git_in(dir.path(), &["init", "-q"]);

        let error = read_working(
            &git(),
            dir.path(),
            &working("nowhere.txt", None, WorkingSide::Untracked),
        )
        .unwrap_err();

        assert!(error.details.is_some());
    }

    #[test]
    fn deserializes_a_working_target() {
        let target: WorkingDiffTarget = serde_json::from_value(serde_json::json!({
            "path": "b",
            "oldPath": null,
            "side": "untracked",
        }))
        .unwrap();

        assert_eq!(target, working("b", None, WorkingSide::Untracked));
    }
}

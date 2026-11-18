use std::collections::HashMap;
use std::path::Path;

use serde::Serialize;

use super::error::{GitError, GitErrorKind};
use super::runner::{Git, Reach};

/// What happened to a file in a commit.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum FileStatus {
    Added,
    Modified,
    Deleted,
    Renamed,
    Copied,
    /// A file became a symlink or a submodule, or the other way round.
    TypeChanged,
}

/// A file a commit changed.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ChangedFile {
    pub status: FileStatus,
    /// The path after the commit.
    pub path: String,
    /// The path before the commit, for a rename or a copy only.
    pub old_path: Option<String>,
    /// Lines added; `None` for a binary file, which has no lines.
    pub additions: Option<u32>,
    /// Lines deleted; `None` for a binary file.
    pub deletions: Option<u32>,
}

/// A file's status and paths, before its line counts are joined in.
#[derive(Debug, PartialEq, Eq)]
struct Change {
    status: FileStatus,
    path: String,
    old_path: Option<String>,
}

/// A file's line counts, `None` each for a binary file.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
struct LineCounts {
    additions: Option<u32>,
    deletions: Option<u32>,
}

/// The files commit `sha` changed against `parent`, or against nothing when
/// it is a root commit. Renames and copies are detected; a merge is read
/// against its first parent only, as the history shows it.
pub fn read(
    git: &Git,
    dir: &Path,
    sha: &str,
    parent: Option<&str>,
) -> Result<Vec<ChangedFile>, GitError> {
    // `--root` diffs a parentless commit against the empty tree; a commit
    // given alone with parents would diff against all of them for a merge.
    let range = match parent {
        Some(parent) => [parent, sha],
        None => ["--root", sha],
    };
    let diff_tree = |format: &'static str| {
        let mut args = vec![
            "diff-tree",
            "-r",
            "-z",
            format,
            "-M",
            "-C",
            "--no-commit-id",
        ];
        args.extend(range);
        args.push("--");
        git.run(dir, args, Reach::Local)
    };
    let changes = parse_name_status(&diff_tree("--name-status")?)?;
    let counts = parse_numstat(&diff_tree("--numstat")?)?;
    Ok(join(changes, &counts))
}

/// Each change with the counts printed for its path. Both lists come from
/// the same diff, so a path missing from the counts would be a git bug: it
/// is shown without counts rather than failing the whole commit.
fn join(changes: Vec<Change>, counts: &HashMap<String, LineCounts>) -> Vec<ChangedFile> {
    changes
        .into_iter()
        .map(|change| {
            let counts = counts.get(&change.path).copied().unwrap_or(LineCounts {
                additions: None,
                deletions: None,
            });
            ChangedFile {
                status: change.status,
                path: change.path,
                old_path: change.old_path,
                additions: counts.additions,
                deletions: counts.deletions,
            }
        })
        .collect()
}

/// `--name-status -z`: a status, then one path, or two (old, new) for a
/// rename or a copy, whose status carries a similarity score (`R100`).
/// Every field ends with a NUL, so a path may hold any other character.
fn parse_name_status(stdout: &str) -> Result<Vec<Change>, GitError> {
    let mut fields = nul_fields(stdout);
    let mut changes = Vec::new();
    while let Some(code) = fields.next() {
        let status = parse_status(code)?;
        let mut next_path = || {
            fields
                .next()
                .map(str::to_owned)
                .ok_or_else(|| malformed("a status has no path"))
        };
        let change = match status {
            FileStatus::Renamed | FileStatus::Copied => {
                let old_path = next_path()?;
                Change {
                    status,
                    path: next_path()?,
                    old_path: Some(old_path),
                }
            }
            _ => Change {
                status,
                path: next_path()?,
                old_path: None,
            },
        };
        changes.push(change);
    }
    Ok(changes)
}

fn parse_status(code: &str) -> Result<FileStatus, GitError> {
    match code.chars().next() {
        Some('A') => Ok(FileStatus::Added),
        Some('M') => Ok(FileStatus::Modified),
        Some('D') => Ok(FileStatus::Deleted),
        Some('R') => Ok(FileStatus::Renamed),
        Some('C') => Ok(FileStatus::Copied),
        Some('T') => Ok(FileStatus::TypeChanged),
        _ => Err(malformed(&format!("unknown file status {code}"))),
    }
}

/// `--numstat -z`: `added<TAB>deleted<TAB>path`, with `-` for both counts of
/// a binary file. A rename or a copy leaves the path empty and follows with
/// two fields, the old path then the new one. Keyed by the new path.
fn parse_numstat(stdout: &str) -> Result<HashMap<String, LineCounts>, GitError> {
    let mut fields = nul_fields(stdout);
    let mut counts = HashMap::new();
    while let Some(field) = fields.next() {
        let mut columns = field.splitn(3, '\t');
        let (Some(additions), Some(deletions), Some(path)) =
            (columns.next(), columns.next(), columns.next())
        else {
            return Err(malformed("a line count has too few columns"));
        };
        let path = if path.is_empty() {
            fields.next();
            fields
                .next()
                .ok_or_else(|| malformed("a renamed line count has no new path"))?
        } else {
            path
        };
        counts.insert(
            path.to_owned(),
            LineCounts {
                additions: parse_count(additions)?,
                deletions: parse_count(deletions)?,
            },
        );
    }
    Ok(counts)
}

fn parse_count(count: &str) -> Result<Option<u32>, GitError> {
    if count == "-" {
        return Ok(None);
    }
    count
        .parse()
        .map(Some)
        .map_err(|_| malformed(&format!("{count} is not a line count")))
}

/// The fields of a `-z` output, where every field ends with a NUL.
fn nul_fields(stdout: &str) -> impl Iterator<Item = &str> {
    stdout.split_terminator('\0')
}

fn malformed(reason: &str) -> GitError {
    GitError::new(
        GitErrorKind::Failed,
        format!("git diff-tree printed something unexpected: {reason}"),
    )
}

#[cfg(test)]
mod tests {
    use std::fs;

    use super::super::testing::git_in;
    use super::*;

    fn change(status: FileStatus, path: &str, old_path: Option<&str>) -> Change {
        Change {
            status,
            path: path.to_owned(),
            old_path: old_path.map(str::to_owned),
        }
    }

    fn counts(additions: Option<u32>, deletions: Option<u32>) -> LineCounts {
        LineCounts {
            additions,
            deletions,
        }
    }

    #[test]
    fn parses_every_status_and_both_paths_of_a_rename_or_copy() {
        let stdout = "A\0new.txt\0M\0src/main.rs\0D\0gone.txt\0R100\0old name.txt\0new name.txt\0C075\0a.rs\0b.rs\0T\0link\0";

        let changes = parse_name_status(stdout).unwrap();

        assert_eq!(
            changes,
            [
                change(FileStatus::Added, "new.txt", None),
                change(FileStatus::Modified, "src/main.rs", None),
                change(FileStatus::Deleted, "gone.txt", None),
                change(FileStatus::Renamed, "new name.txt", Some("old name.txt")),
                change(FileStatus::Copied, "b.rs", Some("a.rs")),
                change(FileStatus::TypeChanged, "link", None),
            ]
        );
    }

    #[test]
    fn keeps_unicode_and_newlines_in_paths() {
        let changes = parse_name_status("M\0caf\u{e9}/line\nbreak.txt\0").unwrap();

        assert_eq!(changes[0].path, "caf\u{e9}/line\nbreak.txt");
    }

    #[test]
    fn parses_no_change() {
        assert!(parse_name_status("").unwrap().is_empty());
        assert!(parse_numstat("").unwrap().is_empty());
    }

    #[test]
    fn refuses_an_unknown_status() {
        assert_eq!(
            parse_name_status("U\0x\0").unwrap_err().kind,
            GitErrorKind::Failed
        );
    }

    #[test]
    fn refuses_a_rename_without_its_new_path() {
        assert_eq!(
            parse_name_status("R100\0old\0").unwrap_err().kind,
            GitErrorKind::Failed
        );
    }

    #[test]
    fn parses_counts_of_text_binary_and_renamed_files() {
        let stdout = "3\t1\tsrc/a b.rs\0-\t-\timage.png\0\
                      1\t2\t\0old.txt\0new.txt\0";

        let counts_by_path = parse_numstat(stdout).unwrap();

        assert_eq!(counts_by_path.len(), 3);
        assert_eq!(counts_by_path["src/a b.rs"], counts(Some(3), Some(1)));
        assert_eq!(counts_by_path["image.png"], counts(None, None));
        assert_eq!(counts_by_path["new.txt"], counts(Some(1), Some(2)));
    }

    #[test]
    fn refuses_a_count_that_is_not_a_number() {
        assert_eq!(
            parse_numstat("x\t1\ta\0").unwrap_err().kind,
            GitErrorKind::Failed
        );
    }

    #[test]
    fn joins_counts_to_changes_by_new_path() {
        let changes = vec![
            change(FileStatus::Renamed, "new.txt", Some("old.txt")),
            change(FileStatus::Added, "image.png", None),
        ];
        let counts_by_path = HashMap::from([
            ("new.txt".to_owned(), counts(Some(1), Some(2))),
            ("image.png".to_owned(), counts(None, None)),
        ]);

        let files = join(changes, &counts_by_path);

        assert_eq!(
            files,
            [
                ChangedFile {
                    status: FileStatus::Renamed,
                    path: "new.txt".to_owned(),
                    old_path: Some("old.txt".to_owned()),
                    additions: Some(1),
                    deletions: Some(2),
                },
                ChangedFile {
                    status: FileStatus::Added,
                    path: "image.png".to_owned(),
                    old_path: None,
                    additions: None,
                    deletions: None,
                },
            ]
        );
    }

    #[test]
    fn serializes_a_changed_file_in_camel_case_with_nulls() {
        let file = ChangedFile {
            status: FileStatus::TypeChanged,
            path: "link".to_owned(),
            old_path: None,
            additions: None,
            deletions: None,
        };

        assert_eq!(
            serde_json::to_value(file).unwrap(),
            serde_json::json!({
                "status": "type-changed",
                "path": "link",
                "oldPath": null,
                "additions": null,
                "deletions": null,
            })
        );
    }

    // Integration: real git in temporary folders.

    fn head(dir: &Path) -> String {
        git_in(dir, &["rev-parse", "HEAD"]).trim().to_owned()
    }

    fn commit_all(dir: &Path, message: &str) -> String {
        git_in(dir, &["add", "-A"]);
        git_in(dir, &["commit", "-q", "-m", message]);
        head(dir)
    }

    #[test]
    fn reads_renames_binaries_and_awkward_paths() {
        let dir = tempfile::tempdir().unwrap();
        git_in(dir.path(), &["init", "-q"]);
        let body = "a stable body\n".repeat(20);
        fs::write(dir.path().join("before.txt"), &body).unwrap();
        let first = commit_all(dir.path(), "first");
        fs::rename(dir.path().join("before.txt"), dir.path().join("after.txt")).unwrap();
        fs::write(dir.path().join("pixel.bin"), [0_u8, 159, 146, 150, 0]).unwrap();
        fs::write(dir.path().join("with space é\nnewline.txt"), "x\n").unwrap();
        let second = commit_all(dir.path(), "second");

        let mut files = read(&Git::locate().unwrap(), dir.path(), &second, Some(&first)).unwrap();
        files.sort_by(|left, right| left.path.cmp(&right.path));

        assert_eq!(
            files,
            [
                ChangedFile {
                    status: FileStatus::Renamed,
                    path: "after.txt".to_owned(),
                    old_path: Some("before.txt".to_owned()),
                    additions: Some(0),
                    deletions: Some(0),
                },
                ChangedFile {
                    status: FileStatus::Added,
                    path: "pixel.bin".to_owned(),
                    old_path: None,
                    additions: None,
                    deletions: None,
                },
                ChangedFile {
                    status: FileStatus::Added,
                    path: "with space é\nnewline.txt".to_owned(),
                    old_path: None,
                    additions: Some(1),
                    deletions: Some(0),
                },
            ]
        );
    }
}

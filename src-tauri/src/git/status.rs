use std::path::Path;

use serde::Serialize;

use super::error::{GitError, GitErrorKind};
use super::runner::{Git, Reach};

/// What happened to a file of the working copy, in the index (staged) or in
/// the work tree (unstaged).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum ChangeStatus {
    Added,
    Modified,
    Deleted,
    Renamed,
    Copied,
    /// A file became a symlink or a submodule, or the other way round.
    TypeChanged,
    /// A file git does not track yet; only ever unstaged.
    Untracked,
}

/// A file with changes on one side of the index.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FileChange {
    pub status: ChangeStatus,
    pub path: String,
    /// The path before a rename or a copy, only for one.
    pub old_path: Option<String>,
}

/// How a file is unmerged: who added, deleted or modified it.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum ConflictKind {
    BothDeleted,
    AddedByUs,
    DeletedByThem,
    AddedByThem,
    DeletedByUs,
    BothAdded,
    BothModified,
}

/// A file a merge, a cherry-pick or a rebase left unmerged.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Conflict {
    pub path: String,
    pub kind: ConflictKind,
}

/// The working copy's changes, in `git status` order (by path). A file
/// partly staged is in both lists.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkingCopyStatus {
    pub staged: Vec<FileChange>,
    pub unstaged: Vec<FileChange>,
    pub conflicted: Vec<Conflict>,
}

/// The changes of the working copy at `dir`, untracked files listed one by
/// one. `--no-optional-locks` keeps status from refreshing the index: that
/// write would wake the file watcher, whose event reads the status again.
pub fn read(git: &Git, dir: &Path) -> Result<WorkingCopyStatus, GitError> {
    let stdout = git.run(
        dir,
        [
            "--no-optional-locks",
            "status",
            "--porcelain=v2",
            "-z",
            "--untracked-files=all",
            "--find-renames",
        ],
        Reach::Local,
    )?;
    parse_status(&stdout)
}

/// `git status --porcelain=v2 -z`: one NUL-terminated record per file, and
/// for a rename or a copy one more field, the path it came from. Headers
/// (`# …`) and ignored files (`! …`) are skipped.
fn parse_status(stdout: &str) -> Result<WorkingCopyStatus, GitError> {
    let mut status = WorkingCopyStatus::default();
    let mut fields = stdout.split_terminator('\0');
    while let Some(record) = fields.next() {
        let (kind, rest) = record.split_at_checked(2).unwrap_or((record, ""));
        match kind {
            "1 " => {
                let (xy, path) = entry(rest, 7, record)?;
                push_sides(&mut status, xy, path, None)?;
            }
            "2 " => {
                let (xy, path) = entry(rest, 8, record)?;
                let old_path = fields
                    .next()
                    .ok_or_else(|| malformed("a rename has no original path"))?;
                push_sides(&mut status, xy, path, Some(old_path))?;
            }
            "u " => {
                let (xy, path) = entry(rest, 9, record)?;
                status.conflicted.push(Conflict {
                    path: path.to_owned(),
                    kind: conflict_kind(xy)?,
                });
            }
            "? " => status.unstaged.push(FileChange {
                status: ChangeStatus::Untracked,
                path: rest.to_owned(),
                old_path: None,
            }),
            "! " => {}
            _ if record.starts_with('#') => {}
            _ => return Err(malformed(&format!("unknown record {record:?}"))),
        }
    }
    Ok(status)
}

/// The `XY` code and the path of a record whose path comes after `fields`
/// space-separated fields. The path is everything after them: it may hold
/// spaces.
fn entry<'a>(rest: &'a str, fields: usize, record: &str) -> Result<(&'a str, &'a str), GitError> {
    let mut parts = rest.splitn(fields + 1, ' ');
    let xy = parts.next().unwrap_or_default();
    let path = parts
        .nth(fields - 1)
        .filter(|path| !path.is_empty() && xy.len() == 2)
        .ok_or_else(|| malformed(&format!("{record:?} has too few fields")))?;
    Ok((xy, path))
}

/// Adds the staged side (`X`) and the unstaged side (`Y`) of a record. The
/// side that renamed or copied the file carries its original path.
fn push_sides(
    status: &mut WorkingCopyStatus,
    xy: &str,
    path: &str,
    old_path: Option<&str>,
) -> Result<(), GitError> {
    let mut codes = xy.chars();
    let (Some(index), Some(work_tree)) = (codes.next(), codes.next()) else {
        return Err(malformed(&format!("{xy} is not a status code")));
    };
    for (code, side) in [
        (index, &mut status.staged),
        (work_tree, &mut status.unstaged),
    ] {
        if let Some(change) = change_status(code)? {
            let old_path = matches!(change, ChangeStatus::Renamed | ChangeStatus::Copied)
                .then(|| old_path.map(str::to_owned))
                .flatten();
            side.push(FileChange {
                status: change,
                path: path.to_owned(),
                old_path,
            });
        }
    }
    Ok(())
}

/// One side's code; `.` is no change on that side.
fn change_status(code: char) -> Result<Option<ChangeStatus>, GitError> {
    Ok(Some(match code {
        '.' => return Ok(None),
        'M' => ChangeStatus::Modified,
        'T' => ChangeStatus::TypeChanged,
        'A' => ChangeStatus::Added,
        'D' => ChangeStatus::Deleted,
        'R' => ChangeStatus::Renamed,
        'C' => ChangeStatus::Copied,
        _ => return Err(malformed(&format!("unknown change code {code}"))),
    }))
}

fn conflict_kind(xy: &str) -> Result<ConflictKind, GitError> {
    Ok(match xy {
        "DD" => ConflictKind::BothDeleted,
        "AU" => ConflictKind::AddedByUs,
        "UD" => ConflictKind::DeletedByThem,
        "UA" => ConflictKind::AddedByThem,
        "DU" => ConflictKind::DeletedByUs,
        "AA" => ConflictKind::BothAdded,
        "UU" => ConflictKind::BothModified,
        _ => return Err(malformed(&format!("unknown conflict code {xy}"))),
    })
}

fn malformed(reason: &str) -> GitError {
    GitError::new(
        GitErrorKind::Failed,
        format!("git status printed something unexpected: {reason}"),
    )
}

#[cfg(test)]
mod tests {
    use std::fs;

    use super::super::testing::{commit_file, git_in};
    use super::*;

    fn change(status: ChangeStatus, path: &str, old_path: Option<&str>) -> FileChange {
        FileChange {
            status,
            path: path.to_owned(),
            old_path: old_path.map(str::to_owned),
        }
    }

    const MODE: &str = "N... 100644 100644 100644";
    const SHAS: &str =
        "0123456789abcdef0123456789abcdef01234567 0123456789abcdef0123456789abcdef01234567";

    #[test]
    fn parses_staged_unstaged_and_untracked_records() {
        let stdout = format!(
            "# branch.oid (initial)\0# branch.head main\0\
             1 M. {MODE} {SHAS} staged only.txt\0\
             1 .D {MODE} {SHAS} gone.txt\0\
             1 AM {MODE} {SHAS} both sides.rs\0\
             2 R. {MODE} {SHAS} R100 new name.txt\0old name.txt\0\
             ? new/été.md\0\
             ! ignored.log\0"
        );

        let status = parse_status(&stdout).unwrap();

        assert_eq!(
            status.staged,
            [
                change(ChangeStatus::Modified, "staged only.txt", None),
                change(ChangeStatus::Added, "both sides.rs", None),
                change(ChangeStatus::Renamed, "new name.txt", Some("old name.txt")),
            ]
        );
        assert_eq!(
            status.unstaged,
            [
                change(ChangeStatus::Deleted, "gone.txt", None),
                change(ChangeStatus::Modified, "both sides.rs", None),
                change(ChangeStatus::Untracked, "new/été.md", None),
            ]
        );
        assert!(status.conflicted.is_empty());
    }

    #[test]
    fn keeps_the_original_path_only_on_the_renaming_side() {
        let stdout = format!("2 RM {MODE} {SHAS} R87 b.txt\0a.txt\0");

        let status = parse_status(&stdout).unwrap();

        assert_eq!(
            status.staged,
            [change(ChangeStatus::Renamed, "b.txt", Some("a.txt"))]
        );
        assert_eq!(
            status.unstaged,
            [change(ChangeStatus::Modified, "b.txt", None)]
        );
    }

    #[test]
    fn parses_every_kind_of_conflict() {
        let codes = ["DD", "AU", "UD", "UA", "DU", "AA", "UU"];
        let stdout: String = codes
            .iter()
            .map(|xy| format!("u {xy} N... 100644 100644 100644 100644 {SHAS} 0123456789abcdef0123456789abcdef01234567 c {xy}.txt\0"))
            .collect();

        let status = parse_status(&stdout).unwrap();

        assert_eq!(
            status
                .conflicted
                .iter()
                .map(|conflict| conflict.kind)
                .collect::<Vec<_>>(),
            [
                ConflictKind::BothDeleted,
                ConflictKind::AddedByUs,
                ConflictKind::DeletedByThem,
                ConflictKind::AddedByThem,
                ConflictKind::DeletedByUs,
                ConflictKind::BothAdded,
                ConflictKind::BothModified,
            ]
        );
        assert_eq!(status.conflicted[6].path, "c UU.txt");
        assert!(status.staged.is_empty() && status.unstaged.is_empty());
    }

    #[test]
    fn keeps_a_newline_inside_a_path() {
        let stdout = format!("1 .M {MODE} {SHAS} two\nlines.txt\0? a\nb\0");

        let status = parse_status(&stdout).unwrap();

        assert_eq!(status.unstaged[0].path, "two\nlines.txt");
        assert_eq!(status.unstaged[1].path, "a\nb");
    }

    #[test]
    fn refuses_a_record_it_does_not_know() {
        assert_eq!(
            parse_status("x what\0").unwrap_err().kind,
            GitErrorKind::Failed
        );
        assert!(parse_status(&format!("1 M. {MODE}\0")).is_err());
        assert!(parse_status(&format!("2 R. {MODE} {SHAS} R100 b\0")).is_err());
        assert!(parse_status(&format!("1 Z. {MODE} {SHAS} b\0")).is_err());
    }

    #[test]
    fn serializes_in_camel_and_kebab_case() {
        let status = WorkingCopyStatus {
            staged: vec![change(ChangeStatus::TypeChanged, "b", Some("a"))],
            unstaged: vec![],
            conflicted: vec![Conflict {
                path: "c".to_owned(),
                kind: ConflictKind::BothModified,
            }],
        };

        assert_eq!(
            serde_json::to_value(status).unwrap(),
            serde_json::json!({
                "staged": [{ "status": "type-changed", "path": "b", "oldPath": "a" }],
                "unstaged": [],
                "conflicted": [{ "path": "c", "kind": "both-modified" }],
            })
        );
    }

    // Integration: real git in temporary folders.

    fn git() -> Git {
        Git::locate().unwrap()
    }

    #[test]
    fn reads_an_empty_repository_with_untracked_files() {
        let dir = tempfile::tempdir().unwrap();
        git_in(dir.path(), &["init", "-q"]);
        fs::create_dir(dir.path().join("dossier é")).unwrap();
        fs::write(dir.path().join("dossier é/un fichier.txt"), "x").unwrap();
        fs::write(dir.path().join("line\nbreak"), "x").unwrap();
        fs::write(dir.path().join("staged.txt"), "x").unwrap();
        git_in(dir.path(), &["add", "--", "staged.txt"]);

        let status = read(&git(), dir.path()).unwrap();

        assert_eq!(
            status.staged,
            [change(ChangeStatus::Added, "staged.txt", None)]
        );
        assert_eq!(
            status.unstaged,
            [
                change(ChangeStatus::Untracked, "dossier é/un fichier.txt", None),
                change(ChangeStatus::Untracked, "line\nbreak", None),
            ]
        );
    }

    #[test]
    fn reads_renames_deletions_and_partly_staged_files() {
        let dir = tempfile::tempdir().unwrap();
        git_in(dir.path(), &["init", "-q"]);
        let body = "a stable line\n".repeat(20);
        commit_file(dir.path(), "before.txt", &body, "first");
        commit_file(dir.path(), "kept.txt", "one\n", "second");
        commit_file(dir.path(), "doomed.txt", "bye\n", "third");
        git_in(dir.path(), &["mv", "before.txt", "after.txt"]);
        fs::write(dir.path().join("kept.txt"), "two\n").unwrap();
        git_in(dir.path(), &["add", "kept.txt"]);
        fs::write(dir.path().join("kept.txt"), "three\n").unwrap();
        fs::remove_file(dir.path().join("doomed.txt")).unwrap();

        let status = read(&git(), dir.path()).unwrap();

        assert_eq!(
            status.staged,
            [
                change(ChangeStatus::Renamed, "after.txt", Some("before.txt")),
                change(ChangeStatus::Modified, "kept.txt", None),
            ]
        );
        assert_eq!(
            status.unstaged,
            [
                change(ChangeStatus::Deleted, "doomed.txt", None),
                change(ChangeStatus::Modified, "kept.txt", None),
            ]
        );
    }

    #[test]
    fn reads_a_conflicted_merge() {
        let dir = tempfile::tempdir().unwrap();
        git_in(dir.path(), &["init", "-q"]);
        commit_file(dir.path(), "a.txt", "base\n", "base");
        git_in(dir.path(), &["switch", "-q", "-c", "other"]);
        commit_file(dir.path(), "a.txt", "theirs\n", "theirs");
        git_in(dir.path(), &["switch", "-q", "main"]);
        commit_file(dir.path(), "a.txt", "ours\n", "ours");
        // A merge that stops on its conflict exits 1: run it by hand.
        let merge = std::process::Command::new("git")
            .arg("-C")
            .arg(dir.path())
            .args(["-c", "user.name=T", "-c", "user.email=t@t.invalid"])
            .args(["merge", "-q", "other"])
            .output()
            .unwrap();
        assert!(!merge.status.success());

        let status = read(&git(), dir.path()).unwrap();

        assert_eq!(
            status.conflicted,
            [Conflict {
                path: "a.txt".to_owned(),
                kind: ConflictKind::BothModified,
            }]
        );
        assert!(status.staged.is_empty());
    }

    #[test]
    fn reports_a_folder_outside_any_repository() {
        let dir = tempfile::tempdir().unwrap();

        let error = read(&git(), dir.path()).unwrap_err();

        assert_eq!(error.kind, GitErrorKind::NotARepository);
    }
}

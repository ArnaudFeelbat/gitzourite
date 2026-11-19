use std::fs;
use std::os::unix::fs::PermissionsExt;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

use super::commit;
use super::error::{GitError, GitErrorKind, classify_stderr};
use super::runner::{Git, Reach};
use super::status;

/// The hooks that may refuse a commit, `pre-merge-commit` for the one a
/// merge makes. Only when one of them exists is a failing commit read as
/// their refusal.
const COMMIT_HOOKS: &[&str] = &[
    "pre-commit",
    "pre-merge-commit",
    "prepare-commit-msg",
    "commit-msg",
];

/// Matched against git's stderr under `LC_ALL=C` when it does not know who
/// commits.
const UNKNOWN_IDENTITY: &[&str] = &[
    "please tell me who you are",
    "unable to auto-detect email address",
    "empty ident name",
];

/// The message of a commit: its summary line, and the paragraphs after it.
#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CommitMessage {
    pub summary: String,
    pub description: Option<String>,
}

/// The commit just made.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Committed {
    /// Its full id.
    pub sha: String,
}

/// The commit HEAD points at, as an amend would replace it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LastCommit {
    pub sha: String,
    /// The whole message, without its trailing newlines.
    pub message: String,
    /// A remote-tracking branch holds it: amending would rewrite a commit
    /// others may have.
    pub pushed: bool,
}

/// Commits what is staged with `message`, or, with `amend`, replaces the
/// last commit by one with the staged changes added and `message` as its
/// message (nothing staged is then fine). The message goes on the command
/// line, so no editor ever opens. Hooks run, and their refusal is
/// `HookFailed` with their output.
pub fn commit(
    git: &Git,
    dir: &Path,
    message: &CommitMessage,
    amend: bool,
) -> Result<Committed, GitError> {
    let summary = message.summary.trim();
    if summary.is_empty() {
        return Err(GitError::new(
            GitErrorKind::Failed,
            "a commit needs a summary",
        ));
    }
    check_ready(git, dir, amend)?;
    // `whitespace` keeps lines starting with `#`, which `strip` (the
    // default when an editor opens) would take for comments.
    let mut args = vec!["commit", "--cleanup=whitespace", "-m", summary];
    let description = message.description.as_deref().map(str::trim);
    if let Some(description) = description.filter(|text| !text.is_empty()) {
        args.extend(["-m", description]);
    }
    if amend {
        args.push("--amend");
    }
    let output = git.output(dir, args, Reach::Local)?;
    if !output.success {
        return Err(commit_failure(git, dir, &output.stdout, &output.stderr));
    }
    let sha = commit::verify(git, dir, "HEAD")?
        .ok_or_else(|| GitError::new(GitErrorKind::Failed, "HEAD is unborn after a commit"))?;
    Ok(Committed { sha })
}

/// HEAD's commit, or `None` on a branch with no commit yet.
pub fn last_commit(git: &Git, dir: &Path) -> Result<Option<LastCommit>, GitError> {
    let Some(sha) = commit::verify(git, dir, "HEAD")? else {
        return Ok(None);
    };
    let message = commit::log(git, dir, &["--format=%B", "--max-count=1", &sha, "--"])?;
    let pushed = git.run(
        dir,
        [
            "for-each-ref",
            "--count=1",
            "--format=%(refname)",
            "--contains",
            sha.as_str(),
            "refs/remotes",
        ],
        Reach::Local,
    )?;
    Ok(Some(LastCommit {
        message: message.trim_end_matches(['\n', '\0']).to_owned(),
        sha,
        pushed: !pushed.trim().is_empty(),
    }))
}

/// Whether git's stderr says it does not know who commits.
pub(crate) fn says_identity_unknown(stderr: &str) -> bool {
    let lowered = stderr.to_lowercase();
    UNKNOWN_IDENTITY
        .iter()
        .any(|phrase| lowered.contains(phrase))
}

/// Refuses, before git runs, what git would refuse with a message that is
/// harder to tell apart from a hook's: unmerged files, nothing staged, an
/// amend with no commit to amend.
fn check_ready(git: &Git, dir: &Path, amend: bool) -> Result<(), GitError> {
    let status = status::read(git, dir)?;
    if !status.conflicted.is_empty() {
        return Err(GitError::new(
            GitErrorKind::UnmergedFiles,
            "unmerged files must be resolved before committing",
        ));
    }
    if amend {
        if commit::verify(git, dir, "HEAD")?.is_none() {
            return Err(GitError::new(
                GitErrorKind::NothingToAmend,
                "there is no commit to amend yet",
            ));
        }
    } else if status.staged.is_empty() {
        return Err(GitError::new(
            GitErrorKind::NothingToCommit,
            "nothing is staged",
        ));
    }
    Ok(())
}

/// Why `git commit` failed once the checks passed: an unknown identity, a
/// hook's refusal when there is a hook, else what stderr says. Hooks print
/// on either stream, so both are kept.
pub(crate) fn commit_failure(git: &Git, dir: &Path, stdout: &str, stderr: &str) -> GitError {
    let printed = [stdout.trim(), stderr.trim()]
        .into_iter()
        .filter(|text| !text.is_empty())
        .collect::<Vec<_>>()
        .join("\n");
    if says_identity_unknown(stderr) {
        return GitError::new(
            GitErrorKind::IdentityUnknown,
            "git does not know who commits",
        )
        .with_details(printed);
    }
    // Whether a hook is there decides only the kind: an unreadable hooks
    // folder leaves the plain failure, still with its details.
    if has_commit_hook(git, dir).unwrap_or(false) {
        return GitError::new(GitErrorKind::HookFailed, "a hook refused the commit")
            .with_details(printed);
    }
    GitError::new(classify_stderr(stderr), "git commit failed").with_details(printed)
}

/// Whether one of the commit hooks exists and may run. `--git-path` follows
/// `core.hooksPath` and worktrees.
fn has_commit_hook(git: &Git, dir: &Path) -> Result<bool, GitError> {
    for hook in COMMIT_HOOKS {
        let stdout = git.run(
            dir,
            ["rev-parse", "--git-path", &format!("hooks/{hook}")],
            Reach::Local,
        )?;
        let path = PathBuf::from(stdout.trim_end_matches('\n'));
        let path = if path.is_absolute() {
            path
        } else {
            dir.join(path)
        };
        let executable = fs::metadata(&path)
            .map(|metadata| metadata.is_file() && metadata.permissions().mode() & 0o111 != 0)
            .unwrap_or(false);
        if executable {
            return Ok(true);
        }
    }
    Ok(false)
}

#[cfg(test)]
mod tests {
    use super::super::testing::{commit_file, git_in, origin_with_clone};
    use super::*;

    fn git() -> Git {
        Git::locate().unwrap()
    }

    /// A repository the app's own git commits in: the identity is the
    /// repository's, not the user's global one.
    fn repository() -> tempfile::TempDir {
        let dir = tempfile::tempdir().unwrap();
        git_in(dir.path(), &["init", "-q"]);
        configure(dir.path());
        dir
    }

    fn configure(dir: &Path) {
        git_in(dir, &["config", "user.name", "Committer"]);
        git_in(
            dir,
            &["config", "user.email", "committer@gitzourite.invalid"],
        );
        git_in(dir, &["config", "commit.gpgsign", "false"]);
    }

    fn message(summary: &str, description: Option<&str>) -> CommitMessage {
        CommitMessage {
            summary: summary.to_owned(),
            description: description.map(str::to_owned),
        }
    }

    fn head_message(dir: &Path) -> String {
        git_in(dir, &["log", "-1", "--format=%B"])
            .trim_end()
            .to_owned()
    }

    fn write_hook(dir: &Path, name: &str, script: &str) {
        let path = dir.join(".git/hooks").join(name);
        fs::write(&path, script).unwrap();
        fs::set_permissions(&path, fs::Permissions::from_mode(0o755)).unwrap();
    }

    #[test]
    fn commits_the_staged_changes_with_a_summary_and_a_description() {
        let dir = repository();
        fs::write(dir.path().join("a.txt"), "a").unwrap();
        fs::write(dir.path().join("left.txt"), "b").unwrap();
        git_in(dir.path(), &["add", "a.txt"]);

        let committed = commit(
            &git(),
            dir.path(),
            &message("  Add a  ", Some("# Not a comment\n\nSecond paragraph.\n")),
            false,
        )
        .unwrap();

        assert_eq!(
            committed.sha,
            git_in(dir.path(), &["rev-parse", "HEAD"]).trim()
        );
        assert_eq!(
            head_message(dir.path()),
            "Add a\n\n# Not a comment\n\nSecond paragraph."
        );
        let left = status::read(&git(), dir.path()).unwrap();
        assert_eq!(left.unstaged.len(), 1);
    }

    #[test]
    fn refuses_a_commit_with_nothing_staged_or_no_summary() {
        let dir = repository();
        fs::write(dir.path().join("a.txt"), "a").unwrap();

        let nothing = commit(&git(), dir.path(), &message("x", None), false).unwrap_err();
        git_in(dir.path(), &["add", "a.txt"]);
        let blank = commit(&git(), dir.path(), &message("  ", None), false).unwrap_err();

        assert_eq!(nothing.kind, GitErrorKind::NothingToCommit);
        assert_eq!(blank.kind, GitErrorKind::Failed);
    }

    #[test]
    fn amends_the_message_with_nothing_staged() {
        let dir = repository();
        commit_file(dir.path(), "a.txt", "a", "first");
        commit_file(dir.path(), "b.txt", "b", "second");
        let parent = git_in(dir.path(), &["rev-parse", "HEAD~1"]);

        let amended = commit(&git(), dir.path(), &message("Second, better", None), true).unwrap();

        assert_eq!(head_message(dir.path()), "Second, better");
        assert_eq!(git_in(dir.path(), &["rev-parse", "HEAD~1"]), parent);
        assert_eq!(
            amended.sha,
            git_in(dir.path(), &["rev-parse", "HEAD"]).trim()
        );
    }

    #[test]
    fn amends_with_the_staged_changes_added() {
        let dir = repository();
        commit_file(dir.path(), "a.txt", "a", "first");
        fs::write(dir.path().join("b.txt"), "b").unwrap();
        git_in(dir.path(), &["add", "b.txt"]);

        commit(&git(), dir.path(), &message("first", None), true).unwrap();

        let files = git_in(dir.path(), &["show", "--format=", "--name-only", "HEAD"]);
        assert_eq!(files.lines().collect::<Vec<_>>(), ["a.txt", "b.txt"]);
        assert_eq!(
            git_in(dir.path(), &["rev-list", "--count", "HEAD"]).trim(),
            "1"
        );
    }

    #[test]
    fn refuses_to_amend_when_there_is_no_commit() {
        let dir = repository();

        let error = commit(&git(), dir.path(), &message("x", None), true).unwrap_err();

        assert_eq!(error.kind, GitErrorKind::NothingToAmend);
    }

    #[test]
    fn makes_the_first_commit_of_a_repository() {
        let dir = repository();
        fs::write(dir.path().join("a.txt"), "a").unwrap();
        git_in(dir.path(), &["add", "a.txt"]);

        let committed = commit(&git(), dir.path(), &message("Initial", None), false).unwrap();

        assert_eq!(committed.sha.len(), 40);
    }

    #[test]
    fn reports_a_refusing_hook_with_its_output() {
        let dir = repository();
        write_hook(
            dir.path(),
            "pre-commit",
            "#!/bin/sh\necho 'lint: 2 problems'\necho 'fix them' >&2\nexit 1\n",
        );
        fs::write(dir.path().join("a.txt"), "a").unwrap();
        git_in(dir.path(), &["add", "a.txt"]);

        let error = commit(&git(), dir.path(), &message("x", None), false).unwrap_err();

        assert_eq!(error.kind, GitErrorKind::HookFailed);
        let details = error.details.unwrap();
        assert!(details.contains("lint: 2 problems"));
        assert!(details.contains("fix them"));
    }

    #[test]
    fn reports_a_refusing_commit_msg_hook() {
        let dir = repository();
        commit_file(dir.path(), "a.txt", "a", "first");
        write_hook(
            dir.path(),
            "commit-msg",
            "#!/bin/sh\necho 'bad message' >&2\nexit 1\n",
        );

        let error = commit(&git(), dir.path(), &message("x", None), true).unwrap_err();

        assert_eq!(error.kind, GitErrorKind::HookFailed);
        assert!(error.details.unwrap().contains("bad message"));
    }

    #[test]
    fn refuses_to_commit_with_unmerged_files() {
        let dir = repository();
        commit_file(dir.path(), "a.txt", "base\n", "base");
        git_in(dir.path(), &["switch", "-q", "-c", "other"]);
        commit_file(dir.path(), "a.txt", "theirs\n", "theirs");
        git_in(dir.path(), &["switch", "-q", "main"]);
        commit_file(dir.path(), "a.txt", "ours\n", "ours");
        let merge = std::process::Command::new("git")
            .arg("-C")
            .arg(dir.path())
            .args(["merge", "-q", "other"])
            .output()
            .unwrap();
        assert!(!merge.status.success());

        let error = commit(&git(), dir.path(), &message("x", None), true).unwrap_err();

        assert_eq!(error.kind, GitErrorKind::UnmergedFiles);
    }

    #[test]
    fn reads_the_last_commit_and_whether_a_remote_has_it() {
        let dir = tempfile::tempdir().unwrap();
        let (_, clone) = origin_with_clone(dir.path());
        configure(&clone);
        let pushed = last_commit(&git(), &clone).unwrap().unwrap();
        commit_file(&clone, "b.txt", "b", "Local only\n\nWith a body.");

        let local = last_commit(&git(), &clone).unwrap().unwrap();

        assert_eq!(pushed.message, "first");
        assert!(pushed.pushed);
        assert_eq!(local.message, "Local only\n\nWith a body.");
        assert!(!local.pushed);
        assert_eq!(local.sha, git_in(&clone, &["rev-parse", "HEAD"]).trim());
    }

    #[test]
    fn has_no_last_commit_on_an_unborn_branch() {
        let dir = repository();

        assert_eq!(last_commit(&git(), dir.path()).unwrap(), None);
    }
}

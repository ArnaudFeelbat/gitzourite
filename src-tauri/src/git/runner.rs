use std::env;
use std::ffi::{OsStr, OsString};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::OnceLock;
use std::thread;

use super::error::{GitError, GitErrorKind, classify_stderr};
use crate::executable;

/// Where Apple's own git lives, tried after Homebrew's: the Command Line
/// Tools' shim, which an app opened from the Finder may not have on `PATH`.
const SYSTEM_LOCATIONS: &[&str] = &["/usr/bin"];

/// Keeps ssh from asking for a passphrase or a host key on a terminal the
/// app does not have: it fails instead, and the failure is reported.
const NON_INTERACTIVE_SSH: &str = "ssh -o BatchMode=yes";

/// What a git command printed, and whether it succeeded.
#[derive(Debug)]
pub struct GitOutput {
    pub success: bool,
    pub stdout: String,
    pub stderr: String,
}

/// What a git command printed, before stdout is decoded.
struct Captured {
    success: bool,
    stdout: Vec<u8>,
    stderr: String,
}

/// Whether the command talks to a remote, which needs ssh made
/// non-interactive on top of the usual environment.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Reach {
    Local,
    Network,
}

/// Whether git reads paths as file names only, which every command but
/// `check-ignore` accepts.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Pathspecs {
    Literal,
    Magic,
}

impl Pathspecs {
    fn env_value(self) -> &'static str {
        match self {
            Self::Literal => "1",
            Self::Magic => "0",
        }
    }
}

/// The git executable, found once per run of the app.
#[derive(Debug, Clone)]
pub struct Git {
    program: PathBuf,
}

impl Git {
    /// The git executable on `PATH`, else at a usual macOS location. Looked
    /// up once: installing git while the app runs needs a restart, as the
    /// git-missing message says.
    pub fn locate() -> Result<Self, GitError> {
        static LOCATED: OnceLock<Option<PathBuf>> = OnceLock::new();
        LOCATED
            .get_or_init(|| executable::locate("git", SYSTEM_LOCATIONS))
            .clone()
            .map(|program| Self { program })
            .ok_or_else(|| GitError::new(GitErrorKind::GitMissing, "no git executable was found"))
    }

    /// Runs `git -C <dir> <args>` and returns what it printed, whatever its
    /// exit status. For commands whose non-zero status is an answer
    /// (`symbolic-ref -q`, `rev-parse --verify -q`).
    pub fn output<I, S>(&self, dir: &Path, args: I, reach: Reach) -> Result<GitOutput, GitError>
    where
        I: IntoIterator<Item = S>,
        S: AsRef<OsStr>,
    {
        self.output_with_env(dir, args, reach, &[])
    }

    /// Like `output`, with extra environment variables for this one run.
    /// `GIT_EDITOR=true` is what keeps a `--continue` from opening an editor:
    /// the variable beats both `core.editor` and the user's own `GIT_EDITOR`.
    pub fn output_with_env<I, S>(
        &self,
        dir: &Path,
        args: I,
        reach: Reach,
        envs: &[(&str, &str)],
    ) -> Result<GitOutput, GitError>
    where
        I: IntoIterator<Item = S>,
        S: AsRef<OsStr>,
    {
        let captured = self.capture(dir, args, reach, Pathspecs::Literal, envs, None)?;
        Ok(GitOutput {
            success: captured.success,
            stdout: decode(captured.stdout, "stdout")?,
            stderr: captured.stderr,
        })
    }

    /// Like `output`, with stdout read as `run_lossy` reads it: for a
    /// command whose non-zero status is an answer and that prints file
    /// contents (`diff --no-index` exits 1 when the files differ).
    pub fn output_lossy<I, S>(
        &self,
        dir: &Path,
        args: I,
        reach: Reach,
    ) -> Result<GitOutput, GitError>
    where
        I: IntoIterator<Item = S>,
        S: AsRef<OsStr>,
    {
        let captured = self.capture(dir, args, reach, Pathspecs::Literal, &[], None)?;
        Ok(GitOutput {
            success: captured.success,
            stdout: String::from_utf8_lossy(&captured.stdout).into_owned(),
            stderr: captured.stderr,
        })
    }

    /// Runs `git -C <dir> <args>` and returns its stdout, or a typed error
    /// read from its stderr when it fails.
    pub fn run<I, S>(&self, dir: &Path, args: I, reach: Reach) -> Result<String, GitError>
    where
        I: IntoIterator<Item = S>,
        S: AsRef<OsStr>,
    {
        decode(self.checked(dir, args, reach, None)?, "stdout")
    }

    /// Like `run`, but bytes that are not UTF-8 become U+FFFD instead of
    /// failing. Only for file contents (a diff of a latin-1 file), which git
    /// prints as stored: everything else git prints is UTF-8, and a stray
    /// byte there is a bug worth reporting.
    pub fn run_lossy<I, S>(&self, dir: &Path, args: I, reach: Reach) -> Result<String, GitError>
    where
        I: IntoIterator<Item = S>,
        S: AsRef<OsStr>,
    {
        let stdout = self.checked(dir, args, reach, None)?;
        Ok(String::from_utf8_lossy(&stdout).into_owned())
    }

    /// Like `run`, with stdout as the bytes git printed: for an object read
    /// raw (`cat-file commit`), whose message may be in any encoding.
    pub fn run_bytes<I, S>(&self, dir: &Path, args: I, reach: Reach) -> Result<Vec<u8>, GitError>
    where
        I: IntoIterator<Item = S>,
        S: AsRef<OsStr>,
    {
        self.checked(dir, args, reach, None)
    }

    /// Like `run`, with `input` written to the command's stdin: how a
    /// message or an object reaches git without ever being an argument.
    pub fn run_with_input<I, S>(
        &self,
        dir: &Path,
        args: I,
        input: &[u8],
    ) -> Result<String, GitError>
    where
        I: IntoIterator<Item = S>,
        S: AsRef<OsStr>,
    {
        decode(
            self.checked(dir, args, Reach::Local, Some(input))?,
            "stdout",
        )
    }

    /// The raw stdout of a command that succeeded, or a typed error read
    /// from its stderr.
    fn checked<I, S>(
        &self,
        dir: &Path,
        args: I,
        reach: Reach,
        input: Option<&[u8]>,
    ) -> Result<Vec<u8>, GitError>
    where
        I: IntoIterator<Item = S>,
        S: AsRef<OsStr>,
    {
        let args: Vec<OsString> = args
            .into_iter()
            .map(|arg| arg.as_ref().to_owned())
            .collect();
        let captured = self.capture(dir, &args, reach, Pathspecs::Literal, &[], input)?;
        if captured.success {
            return Ok(captured.stdout);
        }
        let attempted = args
            .first()
            .map(|subcommand| subcommand.to_string_lossy().into_owned())
            .unwrap_or_default();
        Err(GitError::new(
            classify_stderr(&captured.stderr),
            format!("git {attempted} failed"),
        )
        .with_details(captured.stderr))
    }

    /// Like `output`, for the commands that literal pathspecs break:
    /// `check-ignore` refuses them, and `stash` relies on magic of its own
    /// (it cleans the stashed untracked files through `:/`). The caller
    /// makes each path it passes safe from pathspec magic itself, by
    /// starting it with `./`, or passes none.
    pub fn output_with_magic<I, S>(
        &self,
        dir: &Path,
        args: I,
        reach: Reach,
    ) -> Result<GitOutput, GitError>
    where
        I: IntoIterator<Item = S>,
        S: AsRef<OsStr>,
    {
        let captured = self.capture(dir, args, reach, Pathspecs::Magic, &[], None)?;
        Ok(GitOutput {
            success: captured.success,
            stdout: decode(captured.stdout, "stdout")?,
            stderr: captured.stderr,
        })
    }

    fn capture<I, S>(
        &self,
        dir: &Path,
        args: I,
        reach: Reach,
        pathspecs: Pathspecs,
        envs: &[(&str, &str)],
        input: Option<&[u8]>,
    ) -> Result<Captured, GitError>
    where
        I: IntoIterator<Item = S>,
        S: AsRef<OsStr>,
    {
        let mut command = Command::new(&self.program);
        command
            .arg("-C")
            .arg(dir)
            .args(args)
            // Before the settings below, so a caller's variable can never
            // undo one of them.
            .envs(envs.iter().copied())
            // Parseable output and English messages, whatever the user's
            // locale; a missing credential fails instead of waiting on a
            // prompt nobody sees.
            .env("LC_ALL", "C")
            .env("GIT_TERMINAL_PROMPT", "0")
            .env("GIT_PAGER", "cat")
            // A path from the UI is a file name, never pathspec magic: a
            // file called `:(top)x` or `*.c` must name that one file.
            .env("GIT_LITERAL_PATHSPECS", pathspecs.env_value())
            .stdin(if input.is_some() {
                Stdio::piped()
            } else {
                Stdio::null()
            })
            .stdout(Stdio::piped())
            .stderr(Stdio::piped());
        if reach == Reach::Network && self.may_set_ssh_command(dir)? {
            command.env("GIT_SSH_COMMAND", NON_INTERACTIVE_SSH);
        }
        let started = |error: std::io::Error| {
            GitError::new(
                GitErrorKind::Failed,
                format!("git could not be started: {error}"),
            )
        };
        let mut child = command.spawn().map_err(started)?;
        let stdin = child.stdin.take();
        // Written from another thread while this one reads stdout and
        // stderr: git may fill a pipe before it has read all its input.
        let output = thread::scope(|scope| {
            if let (Some(mut stdin), Some(input)) = (stdin, input) {
                scope.spawn(move || {
                    // A git that exits early closes the pipe; its exit status
                    // and stderr then say why, which is what is reported.
                    let _ = stdin.write_all(input);
                });
            }
            child.wait_with_output()
        })
        .map_err(started)?;
        Ok(Captured {
            success: output.status.success(),
            stdout: output.stdout,
            stderr: String::from_utf8_lossy(&output.stderr).into_owned(),
        })
    }

    /// The user's own ssh setup wins: only when neither `GIT_SSH_COMMAND`,
    /// `GIT_SSH` nor `core.sshCommand` is set does the app pick the command.
    fn may_set_ssh_command(&self, dir: &Path) -> Result<bool, GitError> {
        if env::var_os("GIT_SSH_COMMAND").is_some() || env::var_os("GIT_SSH").is_some() {
            return Ok(false);
        }
        let configured = self.output(dir, ["config", "--get", "core.sshCommand"], Reach::Local)?;
        Ok(!configured.success)
    }
}

fn decode(bytes: Vec<u8>, stream: &str) -> Result<String, GitError> {
    String::from_utf8(bytes).map_err(|_| {
        GitError::new(
            GitErrorKind::Failed,
            format!("git printed non-UTF-8 text on {stream}"),
        )
    })
}

#[cfg(test)]
mod tests {
    use std::fs;

    use super::*;

    #[test]
    fn runs_git_and_returns_its_stdout() {
        let dir = tempfile::tempdir().unwrap();
        let git = Git::locate().unwrap();

        let version = git.run(dir.path(), ["--version"], Reach::Local).unwrap();

        assert!(version.starts_with("git version"));
    }

    #[test]
    fn reads_bytes_that_are_not_utf8_lossily_only_when_asked() {
        let dir = tempfile::tempdir().unwrap();
        let git = Git::locate().unwrap();
        git.run(dir.path(), ["init", "-q"], Reach::Local).unwrap();
        fs::write(dir.path().join("latin1.txt"), b"caf\xe9\n").unwrap();
        let blob = ["hash-object", "-w", "latin1.txt"];
        let sha = git.run(dir.path(), blob, Reach::Local).unwrap();
        let show = ["cat-file", "blob", sha.trim()];

        let strict = git.run(dir.path(), show, Reach::Local).unwrap_err();
        let lossy = git.run_lossy(dir.path(), show, Reach::Local).unwrap();

        assert_eq!(strict.kind, GitErrorKind::Failed);
        assert_eq!(lossy, "caf\u{fffd}\n");
    }

    #[test]
    fn runs_git_with_the_extra_environment_asked_for() {
        let dir = tempfile::tempdir().unwrap();
        let git = Git::locate().unwrap();
        git.run(dir.path(), ["init", "-q"], Reach::Local).unwrap();
        git.run(dir.path(), ["config", "core.editor", "vi"], Reach::Local)
            .unwrap();

        let editor = git
            .output_with_env(
                dir.path(),
                ["var", "GIT_EDITOR"],
                Reach::Local,
                &[("GIT_EDITOR", "true")],
            )
            .unwrap();
        let pager = git
            .output_with_env(
                dir.path(),
                ["var", "GIT_PAGER"],
                Reach::Local,
                &[("GIT_PAGER", "less")],
            )
            .unwrap();

        assert_eq!(editor.stdout, "true\n");
        assert_eq!(pager.stdout, "cat\n");
    }

    #[test]
    fn writes_input_to_stdin_larger_than_a_pipe_holds() {
        let dir = tempfile::tempdir().unwrap();
        let git = Git::locate().unwrap();
        git.run(dir.path(), ["init", "-q"], Reach::Local).unwrap();
        // Several times what a pipe buffers, so git writes while it reads.
        let input = "line   \n".repeat(100_000);

        let cleaned = git
            .run_with_input(dir.path(), ["stripspace"], input.as_bytes())
            .unwrap();

        assert_eq!(cleaned, "line\n".repeat(100_000));
    }

    #[test]
    fn types_a_failure_from_stderr_and_keeps_stderr_as_details() {
        let dir = tempfile::tempdir().unwrap();
        let git = Git::locate().unwrap();

        let error = git
            .run(dir.path(), ["rev-parse", "--show-toplevel"], Reach::Local)
            .unwrap_err();

        assert_eq!(error.kind, GitErrorKind::NotARepository);
        assert_eq!(error.message, "git rev-parse failed");
        assert!(error.details.unwrap().contains("not a git repository"));
    }
}

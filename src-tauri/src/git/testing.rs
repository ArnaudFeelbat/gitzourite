//! Helpers the integration tests share: real git in temporary folders.

use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;

/// Runs git in `dir` with an identity and settings of its own, so the
/// user's global configuration does not change what a test sees.
pub fn git_in(dir: &Path, args: &[&str]) -> String {
    git_with(dir, args, &[])
}

/// Like `git_in`, with author and committer dates pinned to `timestamp`
/// (unix seconds), so the order of commits does not depend on the clock.
pub fn git_at(dir: &Path, timestamp: i64, args: &[&str]) -> String {
    let date = format!("@{timestamp} +0000");
    git_with(
        dir,
        args,
        &[("GIT_AUTHOR_DATE", &date), ("GIT_COMMITTER_DATE", &date)],
    )
}

/// A bare repository `origin.git` in `dir` whose `main` holds one commit,
/// and a clone of it, `clone`, on `main`. The remote is a local path: push
/// and fetch need no network.
pub fn origin_with_clone(dir: &Path) -> (PathBuf, PathBuf) {
    let origin = dir.join("origin.git");
    git_in(dir, &["init", "-q", "--bare", path_arg(&origin)]);
    let clone = clone_of(&origin, dir, "clone");
    commit_file(&clone, "README.md", "readme\n", "first");
    git_in(&clone, &["push", "-q", "-u", "origin", "main"]);
    (origin, clone)
}

/// Another clone of `origin`, in `dir/name`: someone else pushing.
pub fn clone_of(origin: &Path, dir: &Path, name: &str) -> PathBuf {
    let clone = dir.join(name);
    git_in(dir, &["clone", "-q", path_arg(origin), path_arg(&clone)]);
    clone
}

/// Writes `content` to `file` in the work tree `dir` and commits it.
pub fn commit_file(dir: &Path, file: &str, content: &str, message: &str) {
    fs::write(dir.join(file), content).unwrap();
    git_in(dir, &["add", "--", file]);
    git_in(dir, &["commit", "-q", "-m", message]);
}

fn path_arg(path: &Path) -> &str {
    path.to_str().unwrap()
}

fn git_with(dir: &Path, args: &[&str], envs: &[(&str, &str)]) -> String {
    let output = Command::new("git")
        .arg("-C")
        .arg(dir)
        .args([
            "-c",
            "user.name=GitZourite Test",
            "-c",
            "user.email=test@gitzourite.invalid",
            "-c",
            "init.defaultBranch=main",
            "-c",
            "commit.gpgsign=false",
            "-c",
            "tag.gpgsign=false",
            "-c",
            "advice.nestedTag=false",
        ])
        .args(args)
        .env("LC_ALL", "C")
        .envs(envs.iter().copied())
        .output()
        .unwrap();
    assert!(
        output.status.success(),
        "git {args:?} failed: {}",
        String::from_utf8_lossy(&output.stderr)
    );
    String::from_utf8(output.stdout).unwrap()
}

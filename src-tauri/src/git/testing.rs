//! Helpers the integration tests share: real git in temporary folders.

use std::fs;
use std::path::{Path, PathBuf};
use std::process::{Command, Output};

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

/// Gives the repository `dir` an identity and settings in its own
/// configuration, for the app's `Git`, which runs without `git_in`'s.
pub fn configure(dir: &Path) {
    git_in(dir, &["config", "user.name", "Committer"]);
    git_in(
        dir,
        &["config", "user.email", "committer@gitzourite.invalid"],
    );
    git_in(dir, &["config", "commit.gpgsign", "false"]);
}

/// A configured repository `dir/repo` whose `main` holds one commit,
/// `base`, with `shared.txt` reading `base`.
pub fn repository(dir: &Path) -> PathBuf {
    let repo = dir.join("repo");
    git_in(dir, &["init", "-q", path_arg(&repo)]);
    configure(&repo);
    commit_file(&repo, "shared.txt", "base\n", "base");
    repo
}

/// Makes `feature` from the branch checked out with `theirs` in `file`,
/// then commits `ours` in `file` on the branch checked out: the two
/// diverge, and conflict when `ours` and `theirs` differ.
pub fn diverge(repo: &Path, file: &str, ours: &str, theirs: &str) {
    git_in(repo, &["branch", "feature"]);
    git_in(repo, &["switch", "-q", "feature"]);
    commit_file(repo, file, theirs, "theirs");
    git_in(repo, &["switch", "-q", "-"]);
    commit_file(repo, file, ours, "ours");
}

/// The full sha `revision` names in `dir`.
pub fn rev_parse(dir: &Path, revision: &str) -> String {
    git_in(dir, &["rev-parse", "--verify", revision])
        .trim()
        .to_owned()
}

fn path_arg(path: &Path) -> &str {
    path.to_str().unwrap()
}

/// Runs a git command that is expected to fail or stop (a merge on
/// conflicts), as a user would in a terminal, with no editor.
pub fn git_stops(dir: &Path, args: &[&str]) {
    let output = pinned(dir, args, &[("GIT_EDITOR", "true")]);
    assert!(!output.status.success(), "git {args:?} did not stop");
}

fn git_with(dir: &Path, args: &[&str], envs: &[(&str, &str)]) -> String {
    let output = pinned(dir, args, envs);
    assert!(
        output.status.success(),
        "git {args:?} failed: {}",
        String::from_utf8_lossy(&output.stderr)
    );
    String::from_utf8(output.stdout).unwrap()
}

fn pinned(dir: &Path, args: &[&str], envs: &[(&str, &str)]) -> Output {
    Command::new("git")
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
        .unwrap()
}

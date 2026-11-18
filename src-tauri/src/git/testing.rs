//! Helpers the integration tests share: real git in temporary folders.

use std::path::Path;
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

use std::path::Path;

use serde::Serialize;

use super::branches::{self, LOCAL_BRANCH_PREFIX, LOCAL_REMOTE};
use super::error::{GitError, GitErrorKind, classify_stderr};
use super::runner::{Git, Reach};

/// The remote a branch with no upstream is pushed to.
pub(crate) const DEFAULT_REMOTE: &str = "origin";

/// Never force-pushed, whatever the UI sends: rewriting them on the remote
/// would rewrite everyone's history.
const PROTECTED_BRANCHES: &[&str] = &["main", "master"];

/// How `push --porcelain` marks a ref it could not update, on stdout.
const PORCELAIN_FAILED: char = '!';
/// The status of a refusal by git's own rules (non-fast-forward, fetch
/// first, stale info), as opposed to `[remote rejected]` by a hook or a
/// branch protection, which retrying with a pull would not fix.
const PORCELAIN_REJECTED: &str = "\t[rejected]";

/// Where a push went.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Pushed {
    pub remote: String,
    /// The branch on the remote that was updated.
    pub branch: String,
    /// Whether the push made it the local branch's upstream.
    pub upstream_set: bool,
}

/// Where a branch is pushed: its upstream, else a branch of the same name on
/// `origin`, which the push then makes its upstream.
#[derive(Debug, Clone, PartialEq, Eq)]
struct Destination {
    remote: String,
    /// The full ref on the remote: `refs/heads/feat/x`.
    remote_ref: String,
    set_upstream: bool,
}

impl Destination {
    fn branch(&self) -> &str {
        self.remote_ref
            .strip_prefix(LOCAL_BRANCH_PREFIX)
            .unwrap_or(&self.remote_ref)
    }
}

/// Fetches every remote. `--prune` drops the remote-tracking branches deleted
/// on their remote: without it they would linger in the sidebar, and a
/// branch tracking one would never show its upstream as gone.
pub fn fetch_all(git: &Git, dir: &Path) -> Result<(), GitError> {
    git.run(dir, ["fetch", "--all", "--prune"], Reach::Network)?;
    Ok(())
}

/// Pushes the local branch `name` to its upstream, or to `origin` with
/// `--set-upstream` when it has none. A push the remote refuses as
/// non-fast-forward is `rejected`, never retried here.
pub fn push(git: &Git, dir: &Path, name: &str) -> Result<Pushed, GitError> {
    branches::validate_name(git, dir, name)?;
    branches::require_local_branch(git, dir, name)?;
    let destination = destination(git, dir, name)?;
    run_push(git, dir, name, &destination, None)
}

/// Pushes `name` over what the remote holds, provided the remote branch is
/// still at `expected`, the tip the user saw when confirming. `main` and
/// `master` are refused here, before git runs, whatever the UI allowed.
pub fn force_push(git: &Git, dir: &Path, name: &str, expected: &str) -> Result<Pushed, GitError> {
    refuse_protected(name)?;
    branches::validate_name(git, dir, name)?;
    if !is_full_sha(expected) {
        return Err(GitError::new(
            GitErrorKind::Failed,
            format!("{expected:?} is not a full commit id"),
        ));
    }
    branches::require_local_branch(git, dir, name)?;
    let destination = destination(git, dir, name)?;
    refuse_protected(destination.branch())?;
    run_push(git, dir, name, &destination, Some(expected))
}

fn refuse_protected(branch: &str) -> Result<(), GitError> {
    if PROTECTED_BRANCHES.contains(&branch) {
        return Err(GitError::new(
            GitErrorKind::ProtectedBranch,
            format!("{branch} is never force-pushed"),
        ));
    }
    Ok(())
}

/// Deletes the branch `name` on the remote `remote` (`git push --delete`),
/// with the user's own credentials, as a push. `main` and `master` are
/// refused here, before git runs: deleting them on the remote would take
/// the shared line away from everyone. The remote-tracking branch goes with
/// it. A branch the remote no longer has is deleted all the same: by its
/// full ref, git sends the deletion, and what is left is a remote without
/// it, as asked.
pub fn delete_remote_branch(
    git: &Git,
    dir: &Path,
    remote: &str,
    name: &str,
) -> Result<(), GitError> {
    if PROTECTED_BRANCHES.contains(&name) {
        return Err(GitError::new(
            GitErrorKind::ProtectedBranch,
            format!("{remote}/{name} is never deleted"),
        ));
    }
    branches::validate_name(git, dir, name)?;
    if !branches::remote_names(git, dir)?
        .iter()
        .any(|known| known == remote)
    {
        return Err(GitError::new(
            GitErrorKind::NoRemote,
            format!("there is no remote {remote}"),
        ));
    }
    // The full ref, so a tag of the same name on the remote is never the
    // one deleted; the remote is a configured one, and nothing after
    // `--end-of-options` is read as an option.
    let remote_ref = format!("{LOCAL_BRANCH_PREFIX}{name}");
    let output = git.output(
        dir,
        [
            "push",
            "--porcelain",
            "--delete",
            "--end-of-options",
            remote,
            remote_ref.as_str(),
        ],
        Reach::Network,
    )?;
    if output.success {
        return Ok(());
    }
    Err(deletion_failure(
        &output.stdout,
        &output.stderr,
        remote,
        name,
    ))
}

/// The error of a remote deletion that failed. Unlike a push, a refusal by
/// the remote itself (`[remote rejected]`: a protected branch, its default
/// branch, a hook) is `rejected` too: there is nothing to force, only the
/// remote's own words to read.
pub(crate) fn deletion_failure(stdout: &str, stderr: &str, remote: &str, name: &str) -> GitError {
    let refused: Vec<&str> = stdout
        .lines()
        .filter(|line| line.starts_with(PORCELAIN_FAILED))
        .collect();
    let kind = if refused.is_empty() {
        classify_stderr(stderr)
    } else {
        GitErrorKind::Rejected
    };
    let details = [stderr.trim_end()]
        .into_iter()
        .chain(refused)
        .filter(|part| !part.is_empty())
        .collect::<Vec<_>>()
        .join("\n");
    GitError::new(kind, format!("git push --delete of {remote}/{name} failed"))
        .with_details(details)
}

/// A sha-1 or sha-256 id in full: a lease on an abbreviation would let git
/// pick whichever object it resolves to.
fn is_full_sha(text: &str) -> bool {
    matches!(text.len(), 40 | 64) && text.bytes().all(|byte| byte.is_ascii_hexdigit())
}

/// The branch's upstream from its configuration, which holds even when the
/// remote-tracking ref is gone; else `origin`, if there is one.
fn destination(git: &Git, dir: &Path, name: &str) -> Result<Destination, GitError> {
    let remote = config_value(git, dir, &format!("branch.{name}.remote"))?;
    let merge = config_value(git, dir, &format!("branch.{name}.merge"))?;
    if let (Some(remote), Some(merge)) = (remote, merge) {
        if remote == LOCAL_REMOTE {
            return Err(GitError::new(
                GitErrorKind::Failed,
                format!("{name} tracks a local branch, which a push cannot update"),
            ));
        }
        return Ok(Destination {
            remote,
            remote_ref: merge,
            set_upstream: false,
        });
    }
    if !branches::remote_names(git, dir)?
        .iter()
        .any(|remote| remote == DEFAULT_REMOTE)
    {
        return Err(GitError::new(
            GitErrorKind::NoRemote,
            format!("{name} has no upstream and there is no {DEFAULT_REMOTE} remote"),
        ));
    }
    Ok(Destination {
        remote: DEFAULT_REMOTE.to_owned(),
        remote_ref: format!("{LOCAL_BRANCH_PREFIX}{name}"),
        set_upstream: true,
    })
}

/// How git reports, under `LC_ALL=C`, a remote name that is not configured:
/// `error: No such remote 'origin'`, with exit status 2.
const NO_SUCH_REMOTE: &str = "no such remote";

/// The URL of `origin`, as git would fetch from it (`url.<base>.insteadOf`
/// applied), or `None` when the repository has no `origin`: pull requests
/// are read from the GitHub repository it names.
pub fn origin_url(git: &Git, dir: &Path) -> Result<Option<String>, GitError> {
    let output = git.output(dir, ["remote", "get-url", DEFAULT_REMOTE], Reach::Local)?;
    if output.success {
        let url = output.stdout.trim_end_matches('\n');
        return Ok(Some(url.to_owned()));
    }
    if output.stderr.to_lowercase().contains(NO_SUCH_REMOTE) {
        return Ok(None);
    }
    Err(
        GitError::new(classify_stderr(&output.stderr), "git remote get-url failed")
            .with_details(output.stderr),
    )
}

/// A configuration value, or `None` when it is not set.
pub(crate) fn config_value(git: &Git, dir: &Path, key: &str) -> Result<Option<String>, GitError> {
    let output = git.output(dir, ["config", "--get", key], Reach::Local)?;
    if output.success {
        let value = output.stdout.strip_suffix('\n').unwrap_or(&output.stdout);
        return Ok(Some(value.to_owned()));
    }
    // An unset key exits 1 silently; anything said is about the repository.
    if output.stderr.trim().is_empty() {
        return Ok(None);
    }
    Err(
        GitError::new(classify_stderr(&output.stderr), "git config failed")
            .with_details(output.stderr),
    )
}

fn run_push(
    git: &Git,
    dir: &Path,
    name: &str,
    destination: &Destination,
    lease: Option<&str>,
) -> Result<Pushed, GitError> {
    // Explicit `<local ref>:<remote ref>`, so push.default and the branch
    // checked out play no part in what is pushed where.
    let refspec = format!(
        "{LOCAL_BRANCH_PREFIX}{name}:{remote_ref}",
        remote_ref = destination.remote_ref
    );
    let mut args = vec!["push".to_owned(), "--porcelain".to_owned()];
    if destination.set_upstream {
        args.push("--set-upstream".to_owned());
    }
    if let Some(expected) = lease {
        args.push(format!(
            "--force-with-lease={remote_ref}:{expected}",
            remote_ref = destination.remote_ref
        ));
    }
    // The remote comes from the configuration, not the UI; still, nothing
    // after this point is read as an option.
    args.extend([
        "--end-of-options".to_owned(),
        destination.remote.clone(),
        refspec,
    ]);
    let output = git.output(dir, &args, Reach::Network)?;
    if !output.success {
        return Err(push_failure(&output.stdout, &output.stderr, name));
    }
    Ok(Pushed {
        remote: destination.remote.clone(),
        branch: destination.branch().to_owned(),
        upstream_set: destination.set_upstream,
    })
}

/// The error of a failed push. With `--porcelain` the reason a ref was
/// refused is on stdout (`!\t<refspec>\t[rejected] (fetch first)`), so those
/// lines join stderr in the details.
fn push_failure(stdout: &str, stderr: &str, name: &str) -> GitError {
    let refused: Vec<&str> = stdout
        .lines()
        .filter(|line| line.starts_with(PORCELAIN_FAILED))
        .collect();
    let kind = if refused.iter().any(|line| line.contains(PORCELAIN_REJECTED)) {
        GitErrorKind::Rejected
    } else {
        classify_stderr(stderr)
    };
    let details = [stderr.trim_end()]
        .into_iter()
        .chain(refused)
        .filter(|part| !part.is_empty())
        .collect::<Vec<_>>()
        .join("\n");
    GitError::new(kind, format!("git push of {name} failed")).with_details(details)
}

#[cfg(test)]
mod tests {
    use std::path::PathBuf;

    use super::super::testing::{clone_of, commit_file, git_in, origin_with_clone};
    use super::*;

    const REJECTED_STDERR: &str = "error: failed to push some refs to '/tmp/origin.git'\n";

    fn git() -> Git {
        Git::locate().unwrap()
    }

    fn rev(dir: &Path, revision: &str) -> String {
        git_in(dir, &["rev-parse", revision]).trim().to_owned()
    }

    fn pushed(branch: &str, upstream_set: bool) -> Pushed {
        Pushed {
            remote: "origin".to_owned(),
            branch: branch.to_owned(),
            upstream_set,
        }
    }

    #[test]
    fn reads_a_porcelain_rejection_as_rejected() {
        for reason in ["fetch first", "non-fast-forward", "stale info"] {
            let stdout = format!(
                "To /tmp/origin.git\n!\trefs/heads/main:refs/heads/main\t[rejected] ({reason})\nDone\n"
            );

            let error = push_failure(&stdout, REJECTED_STDERR, "main");

            assert_eq!(error.kind, GitErrorKind::Rejected, "{reason}");
            assert_eq!(
                error.details.unwrap(),
                format!(
                    "error: failed to push some refs to '/tmp/origin.git'\n\
                     !\trefs/heads/main:refs/heads/main\t[rejected] ({reason})"
                )
            );
        }
    }

    #[test]
    fn leaves_a_refusal_by_the_remote_as_a_failure() {
        let stdout = "To /tmp/origin.git\n!\trefs/heads/main:refs/heads/main\t[remote rejected] (pre-receive hook declined)\nDone\n";

        let error = push_failure(stdout, REJECTED_STDERR, "main");

        assert_eq!(error.kind, GitErrorKind::Failed);
    }

    #[test]
    fn reads_a_push_failure_without_porcelain_lines_from_stderr() {
        let stderr = "git@github.com: Permission denied (publickey).\nfatal: Could not read from remote repository.\n";

        assert_eq!(push_failure("", stderr, "x").kind, GitErrorKind::AuthFailed);
    }

    #[test]
    fn serializes_a_push_in_camel_case() {
        assert_eq!(
            serde_json::to_value(pushed("feat/x", true)).unwrap(),
            serde_json::json!({ "remote": "origin", "branch": "feat/x", "upstreamSet": true })
        );
    }

    #[test]
    fn accepts_only_full_shas_as_a_lease() {
        assert!(is_full_sha(&"a".repeat(40)));
        assert!(is_full_sha(&"0".repeat(64)));
        assert!(!is_full_sha("abc1234"));
        assert!(!is_full_sha(&"g".repeat(40)));
    }

    // Integration: a local bare repository stands for the remote.

    /// The origin, a clone with `feat/x` pushed and tracked, and a second
    /// clone that stands for another person.
    fn shared_feature(dir: &Path) -> (PathBuf, PathBuf, PathBuf) {
        let (origin, clone) = origin_with_clone(dir);
        git_in(&clone, &["switch", "-q", "-c", "feat/x"]);
        commit_file(&clone, "x.txt", "x\n", "feature");
        git_in(&clone, &["push", "-q", "-u", "origin", "feat/x"]);
        let other = clone_of(&origin, dir, "other");
        (origin, clone, other)
    }

    #[test]
    fn fetches_new_commits_and_prunes_deleted_branches() {
        let dir = tempfile::tempdir().unwrap();
        let (origin, clone, other) = shared_feature(dir.path());
        git_in(&other, &["switch", "-q", "main"]);
        commit_file(&other, "o.txt", "o\n", "from someone else");
        git_in(&other, &["push", "-q", "origin", "main"]);
        git_in(&origin, &["branch", "-q", "-D", "feat/x"]);

        fetch_all(&git(), &clone).unwrap();

        assert_eq!(rev(&clone, "origin/main"), rev(&other, "main"));
        assert!(git_in(&clone, &["branch", "-r", "--list", "origin/feat/x"]).is_empty());
    }

    #[test]
    fn pushes_a_branch_without_upstream_and_sets_it() {
        let dir = tempfile::tempdir().unwrap();
        let (origin, clone) = origin_with_clone(dir.path());
        git_in(&clone, &["switch", "-q", "-c", "feat/new"]);
        commit_file(&clone, "n.txt", "n\n", "new");

        let result = push(&git(), &clone, "feat/new").unwrap();

        assert_eq!(result, pushed("feat/new", true));
        assert_eq!(rev(&origin, "feat/new"), rev(&clone, "feat/new"));
        assert_eq!(
            git_in(
                &clone,
                &["rev-parse", "--abbrev-ref", "feat/new@{upstream}"]
            )
            .trim(),
            "origin/feat/new"
        );
    }

    #[test]
    fn pushes_a_branch_to_its_upstream() {
        let dir = tempfile::tempdir().unwrap();
        let (origin, clone, _) = shared_feature(dir.path());
        commit_file(&clone, "y.txt", "y\n", "more");
        // Not checked out: the push names the branch, not HEAD.
        git_in(&clone, &["switch", "-q", "main"]);

        let result = push(&git(), &clone, "feat/x").unwrap();

        assert_eq!(result, pushed("feat/x", false));
        assert_eq!(rev(&origin, "feat/x"), rev(&clone, "feat/x"));
    }

    #[test]
    fn reports_a_push_behind_the_remote_as_rejected() {
        let dir = tempfile::tempdir().unwrap();
        let (origin, clone, other) = shared_feature(dir.path());
        git_in(&other, &["switch", "-q", "feat/x"]);
        commit_file(&other, "o.txt", "o\n", "theirs");
        git_in(&other, &["push", "-q", "origin", "feat/x"]);
        commit_file(&clone, "m.txt", "m\n", "mine");

        let error = push(&git(), &clone, "feat/x").unwrap_err();

        assert_eq!(error.kind, GitErrorKind::Rejected);
        assert!(error.details.unwrap().contains("[rejected]"));
        assert_eq!(rev(&origin, "feat/x"), rev(&other, "feat/x"));
    }

    #[test]
    fn reports_a_missing_branch_as_not_found() {
        let dir = tempfile::tempdir().unwrap();
        let (_, clone) = origin_with_clone(dir.path());

        let error = push(&git(), &clone, "nope").unwrap_err();

        assert_eq!(error.kind, GitErrorKind::NotFound);
    }

    #[test]
    fn reads_the_url_of_origin() {
        let dir = tempfile::tempdir().unwrap();
        let (origin, clone) = origin_with_clone(dir.path());
        git_in(
            &clone,
            &[
                "remote",
                "set-url",
                "origin",
                "git@github.com:octo/hello.git",
            ],
        );
        git_in(
            &clone,
            &["remote", "add", "upstream", origin.to_str().unwrap()],
        );

        let url = origin_url(&git(), &clone).unwrap();

        assert_eq!(url.as_deref(), Some("git@github.com:octo/hello.git"));
    }

    #[test]
    fn reads_no_url_when_there_is_no_origin() {
        let dir = tempfile::tempdir().unwrap();
        let (_, clone) = origin_with_clone(dir.path());
        git_in(&clone, &["remote", "rename", "origin", "upstream"]);

        let url = origin_url(&git(), &clone).unwrap();

        assert_eq!(url, None);
    }

    #[test]
    fn reports_a_folder_outside_any_repository_when_reading_origin() {
        let dir = tempfile::tempdir().unwrap();

        let error = origin_url(&git(), dir.path()).unwrap_err();

        assert_eq!(error.kind, GitErrorKind::NotARepository);
    }

    #[test]
    fn needs_an_origin_to_push_a_branch_without_upstream() {
        let dir = tempfile::tempdir().unwrap();
        git_in(dir.path(), &["init", "-q"]);
        commit_file(dir.path(), "a.txt", "a\n", "first");

        let error = push(&git(), dir.path(), "main").unwrap_err();

        assert_eq!(error.kind, GitErrorKind::NoRemote);
    }

    #[test]
    fn force_pushes_when_the_remote_is_where_the_user_saw_it() {
        let dir = tempfile::tempdir().unwrap();
        let (origin, clone, _) = shared_feature(dir.path());
        let seen = rev(&clone, "origin/feat/x");
        git_in(&clone, &["commit", "-q", "--amend", "-m", "rewritten"]);

        let result = force_push(&git(), &clone, "feat/x", &seen).unwrap();

        assert_eq!(result, pushed("feat/x", false));
        assert_eq!(rev(&origin, "feat/x"), rev(&clone, "feat/x"));
    }

    #[test]
    fn refuses_a_force_push_on_a_stale_lease() {
        let dir = tempfile::tempdir().unwrap();
        let (origin, clone, other) = shared_feature(dir.path());
        let seen = rev(&clone, "origin/feat/x");
        git_in(&other, &["switch", "-q", "feat/x"]);
        commit_file(&other, "o.txt", "o\n", "theirs");
        git_in(&other, &["push", "-q", "origin", "feat/x"]);
        git_in(&clone, &["commit", "-q", "--amend", "-m", "rewritten"]);

        let error = force_push(&git(), &clone, "feat/x", &seen).unwrap_err();

        assert_eq!(error.kind, GitErrorKind::Rejected);
        assert!(error.details.unwrap().contains("stale info"));
        assert_eq!(rev(&origin, "feat/x"), rev(&other, "feat/x"));
    }

    #[test]
    fn never_force_pushes_main_or_master() {
        let dir = tempfile::tempdir().unwrap();
        let (origin, clone) = origin_with_clone(dir.path());
        let before = rev(&origin, "main");
        git_in(&clone, &["commit", "-q", "--amend", "-m", "rewritten"]);
        git_in(&clone, &["branch", "-q", "master"]);

        for name in ["main", "master"] {
            let error = force_push(&git(), &clone, name, &before).unwrap_err();
            assert_eq!(error.kind, GitErrorKind::ProtectedBranch, "{name}");
        }
        assert_eq!(rev(&origin, "main"), before);
        assert!(git_in(&origin, &["branch", "--list", "master"]).is_empty());
    }

    #[test]
    fn never_force_pushes_onto_a_remote_main() {
        let dir = tempfile::tempdir().unwrap();
        let (origin, clone) = origin_with_clone(dir.path());
        let before = rev(&origin, "main");
        git_in(&clone, &["switch", "-q", "-c", "topic"]);
        git_in(
            &clone,
            &["branch", "-q", "--set-upstream-to", "origin/main"],
        );
        git_in(&clone, &["commit", "-q", "--amend", "-m", "rewritten"]);

        let error = force_push(&git(), &clone, "topic", &before).unwrap_err();

        assert_eq!(error.kind, GitErrorKind::ProtectedBranch);
        assert_eq!(rev(&origin, "main"), before);
    }

    #[test]
    fn deletes_a_remote_branch_and_its_remote_tracking_branch() {
        let dir = tempfile::tempdir().unwrap();
        let (origin, clone, _) = shared_feature(dir.path());

        delete_remote_branch(&git(), &clone, "origin", "feat/x").unwrap();

        assert!(git_in(&origin, &["branch", "--list", "feat/x"]).is_empty());
        assert!(git_in(&clone, &["branch", "-r", "--list", "origin/feat/x"]).is_empty());
        // The local branch stays, its upstream now gone.
        assert_eq!(
            git_in(&clone, &["branch", "--list", "feat/x"]).trim(),
            "* feat/x"
        );
    }

    #[test]
    fn deletes_a_branch_the_remote_no_longer_has() {
        let dir = tempfile::tempdir().unwrap();
        let (origin, clone, _) = shared_feature(dir.path());
        git_in(&origin, &["branch", "-q", "-D", "feat/x"]);

        delete_remote_branch(&git(), &clone, "origin", "feat/x").unwrap();

        assert!(git_in(&clone, &["branch", "-r", "--list", "origin/feat/x"]).is_empty());
    }

    #[test]
    fn deletes_the_branch_not_a_tag_of_the_same_name() {
        let dir = tempfile::tempdir().unwrap();
        let (origin, clone, _) = shared_feature(dir.path());
        git_in(&clone, &["tag", "feat/x"]);
        git_in(&clone, &["push", "-q", "origin", "refs/tags/feat/x"]);

        delete_remote_branch(&git(), &clone, "origin", "feat/x").unwrap();

        assert!(git_in(&origin, &["branch", "--list", "feat/x"]).is_empty());
        assert_eq!(
            git_in(&origin, &["tag", "--list", "feat/x"]).trim(),
            "feat/x"
        );
    }

    #[test]
    fn reports_a_deletion_the_remote_refuses_as_rejected() {
        let dir = tempfile::tempdir().unwrap();
        let (origin, clone, _) = shared_feature(dir.path());
        let hook = origin.join("hooks").join("pre-receive");
        std::fs::write(&hook, "#!/bin/sh\necho 'branch protected' >&2\nexit 1\n").unwrap();
        let mut permissions = std::fs::metadata(&hook).unwrap().permissions();
        std::os::unix::fs::PermissionsExt::set_mode(&mut permissions, 0o755);
        std::fs::set_permissions(&hook, permissions).unwrap();

        let error = delete_remote_branch(&git(), &clone, "origin", "feat/x").unwrap_err();

        assert_eq!(error.kind, GitErrorKind::Rejected);
        assert!(error.details.unwrap().contains("[remote rejected]"));
        assert_eq!(
            git_in(&origin, &["branch", "--list", "feat/x"]).trim(),
            "feat/x"
        );
    }

    #[test]
    fn never_deletes_a_remote_main_or_master() {
        let dir = tempfile::tempdir().unwrap();
        let (origin, clone) = origin_with_clone(dir.path());

        for name in ["main", "master"] {
            let error = delete_remote_branch(&git(), &clone, "origin", name).unwrap_err();
            assert_eq!(error.kind, GitErrorKind::ProtectedBranch, "{name}");
        }
        // Still there: git_in fails on a missing ref.
        git_in(&origin, &["rev-parse", "--verify", "-q", "refs/heads/main"]);
    }

    #[test]
    fn needs_a_known_remote_and_a_valid_name_to_delete() {
        let dir = tempfile::tempdir().unwrap();
        let (_, clone, _) = shared_feature(dir.path());

        let unknown = delete_remote_branch(&git(), &clone, "elsewhere", "feat/x").unwrap_err();
        let invalid = delete_remote_branch(&git(), &clone, "origin", "--all").unwrap_err();

        assert_eq!(unknown.kind, GitErrorKind::NoRemote);
        assert_eq!(invalid.kind, GitErrorKind::InvalidBranchName);
    }

    #[test]
    fn reads_a_deletion_failure_without_porcelain_lines_from_stderr() {
        let stderr = "fatal: unable to access 'https://github.com/x/y.git/': Could not resolve host: github.com\n";

        let error = deletion_failure("", stderr, "origin", "feat/x");

        assert_eq!(error.kind, GitErrorKind::Network);
    }
}

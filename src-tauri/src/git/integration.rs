//! What merging, pulling, cherry-picking and reverting share: the outcome
//! they report, how their failures are read, and the checks every ref from
//! the UI goes through before git sees it.

use std::path::Path;

use serde::Serialize;

use super::branches::{self, LOCAL_BRANCH_PREFIX};
use super::commit;
use super::committing;
use super::error::{GitError, GitErrorKind, classify_stderr};
use super::runner::{Git, GitOutput, Reach};
use super::status::{self, Conflict};

/// Given to every command that may commit or continue: `true` exits at once,
/// so git takes the message it prepared and never waits on an editor nobody
/// sees.
pub const NO_EDITOR: &[(&str, &str)] = &[("GIT_EDITOR", "true")];

const REMOTE_BRANCH_PREFIX: &str = "refs/remotes/";

// Matched, lowercased, against git's stderr under `LC_ALL=C`. Only the
// integration commands read them: elsewhere, the same words could mean
// something else.
/// Local changes or untracked files git refuses to touch: `Your local
/// changes to the following files would be overwritten by merge`, the
/// untracked variant, cherry-pick's `your local changes would be
/// overwritten by cherry-pick`, and the refusals of a rebase (`cannot pull
/// with rebase: You have unstaged changes`, `Your index contains uncommitted
/// changes`).
const WOULD_OVERWRITE: &[&str] = &[
    "would be overwritten by",
    "cannot pull with rebase",
    "you have unstaged changes",
    "your index contains uncommitted changes",
];
/// `fatal: Not possible to fast-forward, aborting.` from a merge or a pull,
/// and `! [rejected]  y -> x  (non-fast-forward)` from a fetch into a branch.
const NOT_FAST_FORWARD: &[&str] = &["not possible to fast-forward", "(non-fast-forward)"];
/// `fatal: refusing to fetch into branch 'refs/heads/x' checked out at ...`.
const CHECKED_OUT: &[&str] = &["refusing to fetch into branch"];
/// `fatal: couldn't find remote ref refs/heads/x`.
const MISSING_REMOTE_REF: &[&str] = &["couldn't find remote ref"];

/// How a merge, a pull, a cherry-pick or a continue ended, when it did not
/// fail.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(tag = "kind", rename_all = "kebab-case")]
pub enum Outcome {
    /// It moved a branch. `head` is the full sha of HEAD after it, or, for a
    /// pull into a branch that is not checked out, of that branch's new tip.
    Done { head: String },
    /// There was nothing to bring in.
    UpToDate,
    /// It stopped on conflicts, listed in path order; the operation is in
    /// progress until it is continued or aborted.
    Conflicted { conflicts: Vec<Conflict> },
}

/// `Done` with HEAD when git succeeded, else what `stopped` reads.
pub fn finish(
    git: &Git,
    dir: &Path,
    output: &GitOutput,
    attempted: &str,
) -> Result<Outcome, GitError> {
    if output.success {
        return Ok(Outcome::Done {
            head: head_sha(git, dir)?,
        });
    }
    stopped(git, dir, output, attempted)
}

/// A failed command that left unmerged files stopped on conflicts, which is
/// an outcome; anything else is an error read from its output.
pub fn stopped(
    git: &Git,
    dir: &Path,
    output: &GitOutput,
    attempted: &str,
) -> Result<Outcome, GitError> {
    let conflicts = conflicts(git, dir)?;
    if conflicts.is_empty() {
        return Err(failure(git, dir, output, attempted));
    }
    Ok(Outcome::Conflicted { conflicts })
}

/// The unmerged files, in path order.
pub fn conflicts(git: &Git, dir: &Path) -> Result<Vec<Conflict>, GitError> {
    let mut conflicts = status::read(git, dir)?.conflicted;
    conflicts.sort_by(|left, right| left.path.cmp(&right.path));
    Ok(conflicts)
}

/// The error of a failed integration command: one of the refusals it is
/// known for, else what commit failures are read as (a hook, an unknown
/// identity), else git's stderr. Stdout joins the details: a merge says
/// there what went wrong.
pub fn failure(git: &Git, dir: &Path, output: &GitOutput, attempted: &str) -> GitError {
    let error = refusal(output, attempted);
    if error.kind != GitErrorKind::Failed {
        return error;
    }
    GitError {
        kind: committing::commit_failure(git, dir, &output.stdout, &output.stderr).kind,
        ..error
    }
}

/// The error of a failed command that commits nothing (a fetch): one of
/// the refusals integration commands are known for, else git's stderr.
pub fn refusal(output: &GitOutput, attempted: &str) -> GitError {
    let details = [output.stderr.trim(), output.stdout.trim()]
        .into_iter()
        .filter(|text| !text.is_empty())
        .collect::<Vec<_>>()
        .join("\n");
    GitError::new(
        refusal_kind(&output.stderr),
        format!("git {attempted} failed"),
    )
    .with_details(details)
}

/// The kind of a failed merge, pull, fetch or cherry-pick, read from its
/// stderr: its own refusals first, then what any git command may say.
pub fn refusal_kind(stderr: &str) -> GitErrorKind {
    let lowered = stderr.to_lowercase();
    let mentions = |phrases: &[&str]| phrases.iter().any(|phrase| lowered.contains(phrase));
    if mentions(WOULD_OVERWRITE) {
        GitErrorKind::WouldOverwrite
    } else if mentions(NOT_FAST_FORWARD) {
        GitErrorKind::NotFastForward
    } else if mentions(CHECKED_OUT) {
        GitErrorKind::CurrentBranch
    } else if mentions(MISSING_REMOTE_REF) {
        GitErrorKind::NotFound
    } else {
        classify_stderr(stderr)
    }
}

/// The full sha of HEAD; on a branch with no commit yet there is nothing to
/// merge into.
pub fn head_sha(git: &Git, dir: &Path) -> Result<String, GitError> {
    commit::verify(git, dir, "HEAD")?
        .ok_or_else(|| GitError::new(GitErrorKind::Failed, "the branch has no commit yet"))
}

/// Whether the commit `ancestor` is reachable from `descendant` (a commit
/// is its own ancestor). Both are full refs or shas.
pub fn is_ancestor(
    git: &Git,
    dir: &Path,
    ancestor: &str,
    descendant: &str,
) -> Result<bool, GitError> {
    let output = git.output(
        dir,
        [
            "merge-base",
            "--is-ancestor",
            "--end-of-options",
            ancestor,
            descendant,
        ],
        Reach::Local,
    )?;
    if output.success {
        return Ok(true);
    }
    // `--is-ancestor` answers no by exiting 1 silently.
    if output.stderr.trim().is_empty() {
        return Ok(false);
    }
    Err(
        GitError::new(classify_stderr(&output.stderr), "git merge-base failed")
            .with_details(output.stderr),
    )
}

/// Refuses a name git would not accept for a branch, and one starting with
/// `+`, which in a refspec means force: no refspec the app builds may.
pub fn require_branch_name(git: &Git, dir: &Path, name: &str) -> Result<(), GitError> {
    if name.starts_with('+') {
        return Err(GitError::new(
            GitErrorKind::InvalidBranchName,
            format!("{name:?} is not a valid branch name"),
        ));
    }
    branches::validate_name(git, dir, name)
}

/// The full ref of the local branch `name`, checked to exist.
pub fn local_branch_ref(git: &Git, dir: &Path, name: &str) -> Result<String, GitError> {
    require_branch_name(git, dir, name)?;
    let reference = format!("{LOCAL_BRANCH_PREFIX}{name}");
    if !branches::ref_exists(git, dir, &reference)? {
        return Err(GitError::new(
            GitErrorKind::NotFound,
            format!("there is no local branch {name}"),
        ));
    }
    Ok(reference)
}

/// The full ref of the remote-tracking branch `remote/name`, checked to
/// exist, `remote` being a configured remote.
pub fn remote_branch_ref(
    git: &Git,
    dir: &Path,
    remote: &str,
    name: &str,
) -> Result<String, GitError> {
    require_remote(git, dir, remote)?;
    require_branch_name(git, dir, name)?;
    let reference = format!("{REMOTE_BRANCH_PREFIX}{remote}/{name}");
    if !branches::ref_exists(git, dir, &reference)? {
        return Err(GitError::new(
            GitErrorKind::NotFound,
            format!("there is no remote branch {remote}/{name}"),
        ));
    }
    Ok(reference)
}

/// Refuses a remote that is not configured: only those names reach git.
pub fn require_remote(git: &Git, dir: &Path, remote: &str) -> Result<(), GitError> {
    if branches::remote_names(git, dir)?
        .iter()
        .any(|known| known == remote)
    {
        return Ok(());
    }
    Err(GitError::new(
        GitErrorKind::NotFound,
        format!("there is no remote {remote}"),
    ))
}

#[cfg(test)]
mod tests {
    use super::super::testing::{git_in, repository};
    use super::*;

    fn git() -> Git {
        Git::locate().unwrap()
    }

    #[test]
    fn reads_a_fast_forward_merge_or_pull_that_is_impossible() {
        let stderr = "hint: Diverging branches can't be fast-forwarded, you need to either:\nhint:\nhint: \tgit merge --no-ff\nfatal: Not possible to fast-forward, aborting.\n";

        assert_eq!(refusal_kind(stderr), GitErrorKind::NotFastForward);
    }

    #[test]
    fn reads_a_fetch_into_a_branch_refused_as_non_fast_forward() {
        let stderr = "From ../origin\n ! [rejected]        y          -> x  (non-fast-forward)\n";

        assert_eq!(refusal_kind(stderr), GitErrorKind::NotFastForward);
    }

    #[test]
    fn reads_local_changes_a_merge_would_overwrite() {
        let stderr = "error: Your local changes to the following files would be overwritten by merge:\n\tf\nPlease commit your changes or stash them before you merge.\nAborting\nMerge with strategy ort failed.\n";

        assert_eq!(refusal_kind(stderr), GitErrorKind::WouldOverwrite);
    }

    #[test]
    fn reads_untracked_files_a_merge_would_overwrite() {
        let stderr = "error: The following untracked working tree files would be overwritten by merge:\n\tf\nPlease move or remove them before you merge.\nAborting\n";

        assert_eq!(refusal_kind(stderr), GitErrorKind::WouldOverwrite);
    }

    #[test]
    fn reads_local_changes_a_cherry_pick_would_overwrite() {
        let stderr = "error: your local changes would be overwritten by cherry-pick.\nhint: commit your changes or stash them to proceed.\nfatal: cherry-pick failed\n";

        assert_eq!(refusal_kind(stderr), GitErrorKind::WouldOverwrite);
    }

    #[test]
    fn reads_a_rebase_refused_for_local_changes() {
        let unstaged = "error: cannot pull with rebase: You have unstaged changes.\nerror: Please commit or stash them.\n";
        let staged = "error: cannot pull with rebase: Your index contains uncommitted changes.\nerror: Please commit or stash them.\n";
        let rebase = "error: cannot rebase: You have unstaged changes.\nerror: Please commit or stash them.\n";

        assert_eq!(refusal_kind(unstaged), GitErrorKind::WouldOverwrite);
        assert_eq!(refusal_kind(staged), GitErrorKind::WouldOverwrite);
        assert_eq!(refusal_kind(rebase), GitErrorKind::WouldOverwrite);
    }

    #[test]
    fn reads_a_fetch_into_a_branch_checked_out_elsewhere() {
        let stderr =
            "fatal: refusing to fetch into branch 'refs/heads/x' checked out at '/tmp/other'\n";

        assert_eq!(refusal_kind(stderr), GitErrorKind::CurrentBranch);
    }

    #[test]
    fn reads_a_branch_missing_on_the_remote() {
        let stderr = "fatal: couldn't find remote ref refs/heads/nope\n";

        assert_eq!(refusal_kind(stderr), GitErrorKind::NotFound);
    }

    #[test]
    fn leaves_network_failures_to_the_common_reading() {
        let stderr = "fatal: unable to access 'https://nowhere.invalid/r.git/': Could not resolve host: nowhere.invalid\n";

        assert_eq!(refusal_kind(stderr), GitErrorKind::Network);
    }

    #[test]
    fn serializes_each_outcome_with_its_kind() {
        let outcomes = [
            Outcome::Done {
                head: "abc".to_owned(),
            },
            Outcome::UpToDate,
            Outcome::Conflicted {
                conflicts: vec![Conflict {
                    path: "a.txt".to_owned(),
                    kind: status::ConflictKind::BothModified,
                }],
            },
        ];

        let json = serde_json::to_value(outcomes).unwrap();

        assert_eq!(
            json,
            serde_json::json!([
                { "kind": "done", "head": "abc" },
                { "kind": "up-to-date" },
                {
                    "kind": "conflicted",
                    "conflicts": [{ "path": "a.txt", "kind": "both-modified" }],
                },
            ])
        );
    }

    #[test]
    fn refuses_a_branch_name_that_would_force_a_refspec() {
        let dir = tempfile::tempdir().unwrap();
        let repo = repository(dir.path());

        let plus = require_branch_name(&git(), &repo, "+main").unwrap_err();
        let dash = require_branch_name(&git(), &repo, "-main").unwrap_err();

        assert_eq!(plus.kind, GitErrorKind::InvalidBranchName);
        assert_eq!(dash.kind, GitErrorKind::InvalidBranchName);
        assert!(require_branch_name(&git(), &repo, "feat/x").is_ok());
    }

    #[test]
    fn resolves_branches_to_full_refs_that_exist() {
        let dir = tempfile::tempdir().unwrap();
        let repo = repository(dir.path());
        git_in(&repo, &["remote", "add", "origin", "../nowhere.git"]);
        git_in(&repo, &["update-ref", "refs/remotes/origin/feat", "HEAD"]);

        let local = local_branch_ref(&git(), &repo, "main").unwrap();
        let remote = remote_branch_ref(&git(), &repo, "origin", "feat").unwrap();
        let missing = local_branch_ref(&git(), &repo, "nope").unwrap_err();
        let no_remote = remote_branch_ref(&git(), &repo, "upstream", "feat").unwrap_err();

        assert_eq!(local, "refs/heads/main");
        assert_eq!(remote, "refs/remotes/origin/feat");
        assert_eq!(missing.kind, GitErrorKind::NotFound);
        assert_eq!(no_remote.kind, GitErrorKind::NotFound);
    }

    #[test]
    fn tells_whether_a_commit_is_an_ancestor_of_another() {
        let dir = tempfile::tempdir().unwrap();
        let repo = repository(dir.path());
        git_in(&repo, &["commit", "-q", "--allow-empty", "-m", "second"]);

        assert!(is_ancestor(&git(), &repo, "HEAD~1", "HEAD").unwrap());
        assert!(!is_ancestor(&git(), &repo, "HEAD", "HEAD~1").unwrap());
    }
}

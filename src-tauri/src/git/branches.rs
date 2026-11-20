use std::path::Path;

use serde::{Deserialize, Serialize};

use super::commit;
use super::error::{GitError, GitErrorKind, classify_stderr};
use super::operation;
use super::runner::{Git, GitOutput, Reach};
use super::worktree;

pub const LOCAL_BRANCH_PREFIX: &str = "refs/heads/";
pub(crate) const REMOTE_BRANCH_PREFIX: &str = "refs/remotes/";

/// What git calls the repository itself when it stands for a remote: the
/// upstream of a branch that tracks another local branch.
pub const LOCAL_REMOTE: &str = ".";

/// Per branch: its full name, its tip, `*` when HEAD points at it, the ref it
/// points to when it is symbolic, then its upstream: the remote-tracking ref,
/// the remote's name, the branch's name on the remote, and how far apart the
/// two are (`ahead 1, behind 2`, `gone`, or nothing when they agree). Ref
/// names hold no NUL nor newline (`check-ref-format`).
const BRANCH_FORMAT: &str = "--format=%(refname)%00%(objectname)%00%(HEAD)%00%(symref)%00%(upstream)%00%(upstream:remotename)%00%(upstream:remoteref)%00%(upstream:track,nobracket)";
const BRANCH_FIELDS: usize = 8;

/// Per local branch: its full name and its upstream's full name.
const TRACKING_FORMAT: &str = "--format=%(refname)%00%(upstream)";

// Matched against git's stderr under `LC_ALL=C`. Only these operations read
// them: elsewhere, the same words could mean something else.
const WOULD_OVERWRITE: &str = "would be overwritten by";
pub(crate) const ALREADY_EXISTS: &str = "already exists";
const NOT_FULLY_MERGED: &str = "is not fully merged";
/// `cannot delete branch 'x' used by worktree at` (git 2.42 and later) and
/// `Cannot delete branch 'x' checked out at` (before).
const CHECKED_OUT: &[&str] = &["used by worktree at", "checked out at"];
const INVALID_REFERENCE: &str = "invalid reference";
/// `fatal: cannot switch branch while merging` (or rebasing, cherry-picking,
/// reverting, in the middle of an am session): what `switch` says when an
/// operation started between `require_idle` and it.
const OPERATION_IN_PROGRESS: &str = "cannot switch branch";
/// What `switch` says when files are left unmerged without an operation.
const UNRESOLVED_INDEX: &str = "you need to resolve your current index first";
const BRANCH_NOT_FOUND: &str = "not found";

/// A local branch, with its upstream when it has one.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LocalBranch {
    pub name: String,
    /// The full sha of its tip.
    pub tip: String,
    /// Whether HEAD points at it.
    pub head: bool,
    pub upstream: Option<Upstream>,
}

/// The branch a local branch pulls from and pushes to.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Upstream {
    /// The remote's name, or `.` when the upstream is a local branch.
    pub remote: String,
    /// The branch's name without the remote: `feat/x` for `origin/feat/x`.
    pub name: String,
    /// The remote-tracking ref no longer exists, typically after the branch
    /// was deleted on the remote and pruned here.
    pub gone: bool,
    /// Commits on the local branch the upstream lacks.
    pub ahead: u32,
    /// Commits on the upstream the local branch lacks.
    pub behind: u32,
}

/// A remote-tracking branch.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RemoteBranch {
    pub remote: String,
    pub name: String,
    pub tip: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BranchList {
    pub local: Vec<LocalBranch>,
    pub remote: Vec<RemoteBranch>,
}

/// The branch to check out.
#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(tag = "kind", rename_all = "kebab-case")]
pub enum CheckoutTarget {
    Local {
        name: String,
    },
    /// Checked out through the local branch that tracks it, made if needed.
    Remote {
        remote: String,
        name: String,
    },
}

/// The local branch now checked out, whether checking out made it, and what
/// it did to bring the branch level with the remote branch checked out.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CheckedOut {
    pub branch: String,
    pub created: bool,
    pub update: BranchUpdate,
}

/// How a checkout through a remote branch left the local branch tracking
/// it, measured against the remote-tracking ref as it is: nothing is
/// fetched.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(tag = "kind", rename_all = "kebab-case")]
pub enum BranchUpdate {
    /// Not moved: a local branch was checked out, the branch was just made
    /// from the remote one, or the remote one has nothing it lacks.
    Unchanged,
    /// It was behind with no commit of its own, and now stands where the
    /// remote branch does: `from` and `to` are its tips before and after.
    FastForwarded {
        from: String,
        to: String,
        commits: u32,
    },
    /// Each has commits the other lacks: only a merge or a rebase can bring
    /// them together, and it is left as it was.
    Diverged { ahead: u32, behind: u32 },
    /// It was behind with no commit of its own, but git refused the
    /// fast-forward once it was checked out, typically for local changes it
    /// would overwrite. It stays checked out, unmoved.
    FastForwardRefused { details: String },
}

/// Where a new branch starts.
#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(tag = "kind", rename_all = "kebab-case")]
pub enum BranchStart {
    Head,
    Local {
        name: String,
    },
    Remote {
        remote: String,
        name: String,
    },
    /// A full sha or an unambiguous abbreviation.
    Commit {
        sha: String,
    },
}

/// The local and remote branches, each in refname order. Symbolic refs
/// (`origin/HEAD`) are left out: they are not branches one works on.
pub fn list(git: &Git, dir: &Path) -> Result<BranchList, GitError> {
    let remotes = remote_names(git, dir)?;
    let stdout = git.run(
        dir,
        ["for-each-ref", BRANCH_FORMAT, "refs/heads", "refs/remotes"],
        Reach::Local,
    )?;
    parse_branches(&stdout, &remotes)
}

/// Checks out a local branch, or the local branch that tracks a remote one,
/// making it when there is none. Nothing is checked out while a merge, a
/// cherry-pick, a rebase or a revert is stopped in progress, nor with files
/// left unmerged: the refusal names the operation, which has its own
/// continue and abort.
pub fn checkout(git: &Git, dir: &Path, target: &CheckoutTarget) -> Result<CheckedOut, GitError> {
    operation::require_idle(git, dir)?;
    match target {
        CheckoutTarget::Local { name } => {
            validate_name(git, dir, name)?;
            require_local_branch(git, dir, name)?;
            switch_to(git, dir, name)?;
            Ok(CheckedOut {
                branch: name.clone(),
                created: false,
                update: BranchUpdate::Unchanged,
            })
        }
        CheckoutTarget::Remote { remote, name } => checkout_remote(git, dir, remote, name),
    }
}

fn checkout_remote(
    git: &Git,
    dir: &Path,
    remote: &str,
    name: &str,
) -> Result<CheckedOut, GitError> {
    let tracking = format!("{REMOTE_BRANCH_PREFIX}{remote}/{name}");
    if !ref_exists(git, dir, &tracking)? {
        return Err(GitError::new(
            GitErrorKind::NotFound,
            format!("there is no remote branch {remote}/{name}"),
        ));
    }
    let stdout = git.run(
        dir,
        ["for-each-ref", TRACKING_FORMAT, "refs/heads"],
        Reach::Local,
    )?;
    if let Some(local) = tracking_branch(&parse_tracking(&stdout)?, &tracking, name) {
        return checkout_tracking(git, dir, local, &tracking);
    }
    validate_name(git, dir, name)?;
    if local_branch_exists(git, dir, name)? {
        return Err(GitError::new(
            GitErrorKind::BranchExists,
            format!("a local branch {name} exists and does not track {remote}/{name}"),
        ));
    }
    // The full ref as start point, so a tag or local branch that shares the
    // short name cannot be picked instead.
    let output = git.output(
        dir,
        ["switch", "--track", "-c", name, tracking.as_str()],
        Reach::Local,
    )?;
    if !output.success {
        return Err(switch_failure(&output, name));
    }
    Ok(CheckedOut {
        branch: name.to_owned(),
        created: true,
        update: BranchUpdate::Unchanged,
    })
}

/// Checks out `local`, the branch tracking the remote-tracking ref
/// `tracking`, then fast-forwards it to that ref when it is behind with no
/// commit of its own. Everything the update needs is read before the
/// switch: once the branch is checked out, nothing but the fast-forward
/// itself runs, and its refusal is an answer, not an error that would hide
/// the checkout.
fn checkout_tracking(
    git: &Git,
    dir: &Path,
    local: String,
    tracking: &str,
) -> Result<CheckedOut, GitError> {
    let local_ref = format!("{LOCAL_BRANCH_PREFIX}{local}");
    let (ahead, behind) = distance(git, dir, &local_ref, tracking)?;
    let tips = if ahead == 0 && behind > 0 {
        Some((tip_of(git, dir, &local_ref)?, tip_of(git, dir, tracking)?))
    } else {
        None
    };
    switch_to(git, dir, &local)?;
    let update = match tips {
        Some((from, to)) => fast_forward(git, dir, tracking, from, to, behind),
        None if behind > 0 => BranchUpdate::Diverged { ahead, behind },
        None => BranchUpdate::Unchanged,
    };
    Ok(CheckedOut {
        branch: local,
        created: false,
        update,
    })
}

/// `git merge --ff-only` of the remote-tracking ref into the branch checked
/// out, which `from` and `to` were read to be the tips of. `--no-autostash`:
/// local changes the update would overwrite are refused, never stashed.
/// Even git failing to run is a refusal here: the checkout it follows
/// happened, and must still be reported.
fn fast_forward(
    git: &Git,
    dir: &Path,
    tracking: &str,
    from: String,
    to: String,
    commits: u32,
) -> BranchUpdate {
    let output = git.output(
        dir,
        [
            "merge",
            "--ff-only",
            "--no-autostash",
            "--end-of-options",
            tracking,
        ],
        Reach::Local,
    );
    match output {
        Ok(output) if output.success => BranchUpdate::FastForwarded { from, to, commits },
        Ok(output) => BranchUpdate::FastForwardRefused {
            details: [output.stderr.trim(), output.stdout.trim()]
                .into_iter()
                .filter(|text| !text.is_empty())
                .collect::<Vec<_>>()
                .join("\n"),
        },
        Err(error) => BranchUpdate::FastForwardRefused {
            details: error.details.unwrap_or(error.message),
        },
    }
}

/// How many commits `local` has that `upstream` lacks, and the other way
/// round. Both are full refs.
fn distance(git: &Git, dir: &Path, local: &str, upstream: &str) -> Result<(u32, u32), GitError> {
    let range = format!("{local}...{upstream}");
    let stdout = git.run(
        dir,
        [
            "rev-list",
            "--left-right",
            "--count",
            "--end-of-options",
            range.as_str(),
        ],
        Reach::Local,
    )?;
    parse_distance(&stdout)
}

/// The full sha the full ref `reference` points at.
fn tip_of(git: &Git, dir: &Path, reference: &str) -> Result<String, GitError> {
    commit::verify(git, dir, &format!("{reference}^{{commit}}"))?.ok_or_else(|| {
        GitError::new(
            GitErrorKind::NotFound,
            format!("{reference} names no commit"),
        )
    })
}

/// `(left, right)` from `rev-list --left-right --count`: two counts
/// separated by a tab.
fn parse_distance(stdout: &str) -> Result<(u32, u32), GitError> {
    let unreadable = || {
        GitError::new(
            GitErrorKind::Failed,
            format!("git rev-list printed {stdout:?} for two counts"),
        )
    };
    let (left, right) = stdout.trim().split_once('\t').ok_or_else(unreadable)?;
    let count = |text: &str| text.parse::<u32>().map_err(|_| unreadable());
    Ok((count(left)?, count(right)?))
}

/// Checks out the commit `sha` (a full id or a unique prefix) as a detached
/// HEAD, and answers its full id. `switch --detach` refuses, as a checkout
/// of a branch does, to overwrite local changes, or to leave an operation
/// stopped in progress; it never takes the id for a branch, and only hex
/// reaches git.
pub fn checkout_commit(git: &Git, dir: &Path, sha: &str) -> Result<String, GitError> {
    operation::require_idle(git, dir)?;
    let full = commit::resolve(git, dir, sha)?;
    let output = git.output(dir, ["switch", "--detach", full.as_str()], Reach::Local)?;
    if !output.success {
        return Err(switch_failure(&output, &full));
    }
    Ok(full)
}

/// Makes the branch `name` at `start`, and checks it out when asked. Nothing
/// is left behind when the checkout is refused: `switch -c` creates the
/// branch only once the work tree has moved.
pub fn create(
    git: &Git,
    dir: &Path,
    name: &str,
    start: &BranchStart,
    checkout: bool,
) -> Result<(), GitError> {
    validate_name(git, dir, name)?;
    if local_branch_exists(git, dir, name)? {
        return Err(GitError::new(
            GitErrorKind::BranchExists,
            format!("a branch named {name} already exists"),
        ));
    }
    let sha = resolve_start(git, dir, start)?;
    // `--no-track`: a branch made from a remote branch here is a new line of
    // work, not that branch's local copy; checking out a remote branch is
    // how one gets a tracking branch.
    let output = if checkout {
        git.output(
            dir,
            ["switch", "--no-track", "-c", name, sha.as_str()],
            Reach::Local,
        )?
    } else {
        git.output(
            dir,
            ["branch", "--no-track", name, sha.as_str()],
            Reach::Local,
        )?
    };
    if !output.success {
        return Err(switch_failure(&output, name));
    }
    Ok(())
}

/// Deletes the local branch `name`. `force` deletes it even when its commits
/// are merged nowhere; the UI sends it only after a second, explicit
/// confirmation that names the branch.
pub fn delete(git: &Git, dir: &Path, name: &str, force: bool) -> Result<(), GitError> {
    validate_name(git, dir, name)?;
    if head_branch(git, dir)?.as_deref() == Some(name) {
        return Err(GitError::new(
            GitErrorKind::CurrentBranch,
            format!("{name} is the branch checked out"),
        ));
    }
    require_local_branch(git, dir, name)?;
    // Git refuses it too, but names the work tree only in prose: listing
    // them gives its path as git keeps it.
    if let Some(holder) = worktree::list(git, dir)?
        .into_iter()
        .find(|worktree| worktree.branch.as_deref() == Some(name))
    {
        return Err(GitError::new(
            GitErrorKind::CheckedOutElsewhere,
            format!("{name} is checked out in another work tree"),
        )
        .with_worktree(holder.path));
    }
    let flag = if force { "-D" } else { "-d" };
    let output = git.output(dir, ["branch", flag, "--", name], Reach::Local)?;
    if output.success {
        return Ok(());
    }
    let kind = if output.stderr.contains(NOT_FULLY_MERGED) {
        GitErrorKind::NotFullyMerged
    } else if CHECKED_OUT
        .iter()
        .any(|phrase| output.stderr.contains(phrase))
    {
        // Checked out elsewhere since the work trees were listed.
        GitErrorKind::CheckedOutElsewhere
    } else if output.stderr.contains(BRANCH_NOT_FOUND) {
        GitErrorKind::NotFound
    } else {
        classify_stderr(&output.stderr)
    };
    Err(GitError::new(kind, format!("git branch {flag} {name} failed")).with_details(output.stderr))
}

/// Refuses a name git would not accept for a branch, with git's own reason.
/// `check-ref-format --branch` also expands `@{-1}` and `-` to the previous
/// branch, so a name is valid only when it comes back unchanged.
pub fn validate_name(git: &Git, dir: &Path, name: &str) -> Result<(), GitError> {
    let invalid = || {
        GitError::new(
            GitErrorKind::InvalidBranchName,
            format!("{name:?} is not a valid branch name"),
        )
    };
    // No branch name starts with a dash; refusing it here also keeps git
    // from ever reading the name as an option.
    if name.is_empty() || name.starts_with('-') {
        return Err(invalid());
    }
    let output = git.output(dir, ["check-ref-format", "--branch", name], Reach::Local)?;
    let normalized = output.stdout.strip_suffix('\n').unwrap_or(&output.stdout);
    if output.success && normalized == name {
        return Ok(());
    }
    if classify_stderr(&output.stderr) == GitErrorKind::NotARepository {
        return Err(
            GitError::new(GitErrorKind::NotARepository, "git check-ref-format failed")
                .with_details(output.stderr),
        );
    }
    Err(invalid().with_details(output.stderr))
}

/// Fails with `not-found` when there is no local branch `name`.
pub fn require_local_branch(git: &Git, dir: &Path, name: &str) -> Result<(), GitError> {
    if local_branch_exists(git, dir, name)? {
        return Ok(());
    }
    Err(GitError::new(
        GitErrorKind::NotFound,
        format!("there is no local branch {name}"),
    ))
}

/// The names of the remotes, as `git remote` prints them.
pub fn remote_names(git: &Git, dir: &Path) -> Result<Vec<String>, GitError> {
    let stdout = git.run(dir, ["remote"], Reach::Local)?;
    Ok(stdout
        .lines()
        .filter(|line| !line.is_empty())
        .map(str::to_owned)
        .collect())
}

pub(crate) fn local_branch_exists(git: &Git, dir: &Path, name: &str) -> Result<bool, GitError> {
    ref_exists(git, dir, &format!("{LOCAL_BRANCH_PREFIX}{name}"))
}

/// Whether the full ref `reference` exists. `show-ref --verify` looks the
/// name up as it is: no revision syntax (`~1`, `^{}`) is interpreted, so a
/// name from the UI can only ever name itself.
pub(crate) fn ref_exists(git: &Git, dir: &Path, reference: &str) -> Result<bool, GitError> {
    let output = git.output(
        dir,
        ["show-ref", "--verify", "--quiet", reference],
        Reach::Local,
    )?;
    if output.success {
        return Ok(true);
    }
    // `--quiet` silences a missing ref: what stderr still says is about the
    // repository itself.
    if output.stderr.trim().is_empty() {
        return Ok(false);
    }
    Err(
        GitError::new(classify_stderr(&output.stderr), "git show-ref failed")
            .with_details(output.stderr),
    )
}

/// The branch HEAD points at, if any: none when HEAD is detached.
pub(crate) fn head_branch(git: &Git, dir: &Path) -> Result<Option<String>, GitError> {
    let output = git.output(dir, ["symbolic-ref", "-q", "HEAD"], Reach::Local)?;
    if !output.success {
        if output.stderr.trim().is_empty() {
            return Ok(None);
        }
        return Err(
            GitError::new(classify_stderr(&output.stderr), "git symbolic-ref failed")
                .with_details(output.stderr),
        );
    }
    let reference = output.stdout.trim();
    Ok(reference
        .strip_prefix(LOCAL_BRANCH_PREFIX)
        .map(str::to_owned))
}

/// The full sha of the commit a new branch starts at, or `not-found`.
fn resolve_start(git: &Git, dir: &Path, start: &BranchStart) -> Result<String, GitError> {
    let (revision, described) = match start {
        BranchStart::Head => ("HEAD".to_owned(), "HEAD".to_owned()),
        BranchStart::Local { name } => {
            existing_ref(git, dir, format!("{LOCAL_BRANCH_PREFIX}{name}"), name)?
        }
        BranchStart::Remote { remote, name } => existing_ref(
            git,
            dir,
            format!("{REMOTE_BRANCH_PREFIX}{remote}/{name}"),
            &format!("{remote}/{name}"),
        )?,
        BranchStart::Commit { sha } => {
            // Only hex reaches rev-parse: no revision syntax, no option.
            if !commit::is_sha_like(sha) {
                return Err(GitError::new(
                    GitErrorKind::NotFound,
                    format!("{sha:?} is not a commit id"),
                ));
            }
            (sha.clone(), sha.clone())
        }
    };
    commit::verify(git, dir, &format!("{revision}^{{commit}}"))?.ok_or_else(|| {
        GitError::new(
            GitErrorKind::NotFound,
            format!("{described} names no commit"),
        )
    })
}

/// The full ref, checked to exist before it is handed to rev-parse.
fn existing_ref(
    git: &Git,
    dir: &Path,
    reference: String,
    described: &str,
) -> Result<(String, String), GitError> {
    if !ref_exists(git, dir, &reference)? {
        return Err(GitError::new(
            GitErrorKind::NotFound,
            format!("there is no branch {described}"),
        ));
    }
    Ok((reference, described.to_owned()))
}

/// `git switch <name>`, with `--no-guess` so a missing local branch fails
/// instead of git quietly making one from a remote branch of that name.
fn switch_to(git: &Git, dir: &Path, name: &str) -> Result<(), GitError> {
    let output = git.output(dir, ["switch", "--no-guess", name], Reach::Local)?;
    if output.success {
        return Ok(());
    }
    Err(switch_failure(&output, name))
}

/// The error of a `switch` or `branch` that git refused.
fn switch_failure(output: &GitOutput, name: &str) -> GitError {
    let kind = if output.stderr.contains(WOULD_OVERWRITE) {
        GitErrorKind::WouldOverwrite
    } else if output.stderr.contains(ALREADY_EXISTS) {
        GitErrorKind::BranchExists
    } else if output.stderr.contains(INVALID_REFERENCE) {
        GitErrorKind::NotFound
    } else if output.stderr.contains(OPERATION_IN_PROGRESS) {
        GitErrorKind::OperationInProgress
    } else if output.stderr.contains(UNRESOLVED_INDEX) {
        GitErrorKind::UnmergedFiles
    } else {
        classify_stderr(&output.stderr)
    };
    GitError::new(kind, format!("git could not check out or create {name}"))
        .with_details(output.stderr.clone())
}

/// The local branch to check out for the remote-tracking ref `tracking`:
/// the one named like the remote branch if it tracks it, else the first
/// that does, in refname order.
fn tracking_branch(branches: &[(String, String)], tracking: &str, name: &str) -> Option<String> {
    let mut trackers = branches
        .iter()
        .filter(|(_, upstream)| upstream == tracking)
        .map(|(local, _)| local);
    let first = trackers.clone().next()?;
    Some(
        trackers
            .find(|local| local.as_str() == name)
            .unwrap_or(first)
            .clone(),
    )
}

/// `(local branch name, upstream full ref)` pairs from `TRACKING_FORMAT`.
fn parse_tracking(stdout: &str) -> Result<Vec<(String, String)>, GitError> {
    stdout
        .lines()
        .map(|line| {
            let Some((refname, upstream)) = line.split_once('\0') else {
                return Err(GitError::new(
                    GitErrorKind::Failed,
                    format!("a branch line has not 2 fields: {line}"),
                ));
            };
            let name = refname.strip_prefix(LOCAL_BRANCH_PREFIX).unwrap_or(refname);
            Ok((name.to_owned(), upstream.to_owned()))
        })
        .collect()
}

fn parse_branches(stdout: &str, remotes: &[String]) -> Result<BranchList, GitError> {
    let mut list = BranchList {
        local: Vec::new(),
        remote: Vec::new(),
    };
    for line in stdout.lines() {
        let fields: Vec<&str> = line.split('\0').collect();
        let &[
            refname,
            tip,
            head,
            symref,
            upstream,
            upstream_remote,
            remote_ref,
            track,
        ] = fields.as_slice()
        else {
            return Err(GitError::new(
                GitErrorKind::Failed,
                format!("a branch line has not {BRANCH_FIELDS} fields: {line}"),
            ));
        };
        if !symref.is_empty() {
            continue;
        }
        if let Some(name) = refname.strip_prefix(LOCAL_BRANCH_PREFIX) {
            list.local.push(LocalBranch {
                name: name.to_owned(),
                tip: tip.to_owned(),
                head: head == "*",
                upstream: parse_upstream(upstream, upstream_remote, remote_ref, track)?,
            });
        } else if let Some(rest) = refname.strip_prefix(REMOTE_BRANCH_PREFIX)
            && let Some((remote, name)) = split_remote(rest, remotes)
        {
            list.remote.push(RemoteBranch {
                remote: remote.to_owned(),
                name: name.to_owned(),
                tip: tip.to_owned(),
            });
        }
    }
    Ok(list)
}

fn parse_upstream(
    upstream: &str,
    remote: &str,
    remote_ref: &str,
    track: &str,
) -> Result<Option<Upstream>, GitError> {
    if upstream.is_empty() {
        return Ok(None);
    }
    let (gone, ahead, behind) = parse_track(track)?;
    Ok(Some(Upstream {
        remote: remote.to_owned(),
        name: upstream_branch_name(upstream, remote, remote_ref).to_owned(),
        gone,
        ahead,
        behind,
    }))
}

/// An upstream's branch name without its remote, from `%(upstream)`,
/// `%(upstream:remotename)` and `%(upstream:remoteref)`: the name of the
/// remote-tracking ref, which is what the sidebar lists; the name on the
/// remote only when a custom refspec maps it elsewhere.
pub(crate) fn upstream_branch_name<'a>(
    upstream: &'a str,
    remote: &str,
    remote_ref: &'a str,
) -> &'a str {
    let tracking_prefix = if remote == LOCAL_REMOTE {
        LOCAL_BRANCH_PREFIX.to_owned()
    } else {
        format!("{REMOTE_BRANCH_PREFIX}{remote}/")
    };
    upstream
        .strip_prefix(&tracking_prefix)
        .or_else(|| remote_ref.strip_prefix(LOCAL_BRANCH_PREFIX))
        .unwrap_or(upstream)
}

/// `%(upstream:track,nobracket)`: empty when in step, `gone`, or `ahead N`,
/// `behind N`, or both joined by `, `.
fn parse_track(track: &str) -> Result<(bool, u32, u32), GitError> {
    if track == "gone" {
        return Ok((true, 0, 0));
    }
    let (mut ahead, mut behind) = (0, 0);
    for part in track.split(", ").filter(|part| !part.is_empty()) {
        let unreadable = || {
            GitError::new(
                GitErrorKind::Failed,
                format!("unreadable upstream distance: {track}"),
            )
        };
        let (word, count) = part.split_once(' ').ok_or_else(unreadable)?;
        let count: u32 = count.parse().map_err(|_| unreadable())?;
        match word {
            "ahead" => ahead = count,
            "behind" => behind = count,
            _ => return Err(unreadable()),
        }
    }
    Ok((false, ahead, behind))
}

/// Splits `<remote>/<branch>` by the known remote names, longest first,
/// since a remote's name may itself hold a `/`. A ref left by a remote since
/// removed is split at its first `/`, so it still shows.
pub(crate) fn split_remote<'a>(rest: &'a str, remotes: &[String]) -> Option<(&'a str, &'a str)> {
    let known = remotes
        .iter()
        .filter_map(|remote| {
            let name = rest.strip_prefix(remote.as_str())?.strip_prefix('/')?;
            Some((&rest[..remote.len()], name))
        })
        .filter(|(_, name)| !name.is_empty())
        .max_by_key(|(remote, _)| remote.len());
    known.or_else(|| rest.split_once('/').filter(|(_, name)| !name.is_empty()))
}

#[cfg(test)]
mod tests {
    use std::fs;
    use std::path::PathBuf;

    use super::super::testing::{commit_file, diverge, git_in, git_stops, origin_with_clone};
    use super::*;

    const ONE: &str = "1111111111111111111111111111111111111111";
    const TWO: &str = "2222222222222222222222222222222222222222";

    fn remotes(names: &[&str]) -> Vec<String> {
        names.iter().map(|name| (*name).to_owned()).collect()
    }

    fn upstream(remote: &str, name: &str, gone: bool, ahead: u32, behind: u32) -> Upstream {
        Upstream {
            remote: remote.to_owned(),
            name: name.to_owned(),
            gone,
            ahead,
            behind,
        }
    }

    fn local(name: &str, tip: &str, head: bool, upstream: Option<Upstream>) -> LocalBranch {
        LocalBranch {
            name: name.to_owned(),
            tip: tip.to_owned(),
            head,
            upstream,
        }
    }

    fn remote(remote: &str, name: &str, tip: &str) -> RemoteBranch {
        RemoteBranch {
            remote: remote.to_owned(),
            name: name.to_owned(),
            tip: tip.to_owned(),
        }
    }

    #[test]
    fn parses_local_branches_with_their_upstreams() {
        let stdout = format!(
            "refs/heads/ahead\0{ONE}\0 \0\0refs/remotes/origin/ahead\0origin\0refs/heads/ahead\0ahead 1, behind 2\n\
             refs/heads/feat/x\0{ONE}\0*\0\0refs/remotes/origin/feat/x\0origin\0refs/heads/feat/x\0\n\
             refs/heads/gone\0{TWO}\0 \0\0refs/remotes/origin/gone\0origin\0refs/heads/gone\0gone\n\
             refs/heads/loc\0{TWO}\0 \0\0refs/heads/main\0.\0refs/heads/main\0behind 3\n\
             refs/heads/lone\0{TWO}\0 \0\0\0\0\0\n"
        );

        let list = parse_branches(&stdout, &remotes(&["origin"])).unwrap();

        assert_eq!(
            list.local,
            [
                local(
                    "ahead",
                    ONE,
                    false,
                    Some(upstream("origin", "ahead", false, 1, 2))
                ),
                local(
                    "feat/x",
                    ONE,
                    true,
                    Some(upstream("origin", "feat/x", false, 0, 0))
                ),
                local(
                    "gone",
                    TWO,
                    false,
                    Some(upstream("origin", "gone", true, 0, 0))
                ),
                local("loc", TWO, false, Some(upstream(".", "main", false, 0, 3))),
                local("lone", TWO, false, None),
            ]
        );
        assert!(list.remote.is_empty());
    }

    #[test]
    fn splits_remote_branches_by_the_longest_known_remote() {
        let stdout = format!(
            "refs/remotes/origin/HEAD\0{ONE}\0 \0refs/remotes/origin/main\0\0\0\0\n\
             refs/remotes/origin/main\0{ONE}\0 \0\0\0\0\0\n\
             refs/remotes/team/a/feat/x\0{TWO}\0 \0\0\0\0\0\n\
             refs/remotes/team/b\0{TWO}\0 \0\0\0\0\0\n\
             refs/remotes/removed/old\0{TWO}\0 \0\0\0\0\0\n"
        );

        let list = parse_branches(&stdout, &remotes(&["origin", "team", "team/a"])).unwrap();

        assert_eq!(
            list.remote,
            [
                remote("origin", "main", ONE),
                remote("team/a", "feat/x", TWO),
                remote("team", "b", TWO),
                remote("removed", "old", TWO),
            ]
        );
    }

    #[test]
    fn names_an_upstream_under_a_remote_with_a_slash() {
        let stdout = format!(
            "refs/heads/x\0{ONE}\0 \0\0refs/remotes/team/a/x\0team/a\0refs/heads/x\0ahead 4\n"
        );

        let list = parse_branches(&stdout, &remotes(&["team", "team/a"])).unwrap();

        assert_eq!(
            list.local,
            [local(
                "x",
                ONE,
                false,
                Some(upstream("team/a", "x", false, 4, 0))
            )]
        );
    }

    #[test]
    fn refuses_a_branch_line_with_missing_fields_or_an_unreadable_distance() {
        let short = parse_branches("refs/heads/main\0abc\n", &[]).unwrap_err();
        let distance = parse_branches(
            &format!("refs/heads/a\0{ONE}\0 \0\0refs/heads/b\0.\0refs/heads/b\0sideways 2\n"),
            &[],
        )
        .unwrap_err();

        assert_eq!(short.kind, GitErrorKind::Failed);
        assert_eq!(distance.kind, GitErrorKind::Failed);
    }

    #[test]
    fn picks_the_same_named_tracking_branch_else_the_first() {
        let branches = vec![
            ("a".to_owned(), "refs/remotes/origin/x".to_owned()),
            ("x".to_owned(), "refs/remotes/origin/x".to_owned()),
            ("y".to_owned(), "refs/remotes/origin/y".to_owned()),
        ];

        assert_eq!(
            tracking_branch(&branches, "refs/remotes/origin/x", "x").as_deref(),
            Some("x")
        );
        assert_eq!(
            tracking_branch(&branches[..1], "refs/remotes/origin/x", "x").as_deref(),
            Some("a")
        );
        assert_eq!(
            tracking_branch(&branches, "refs/remotes/origin/z", "z"),
            None
        );
    }

    #[test]
    fn serializes_the_branch_list_in_camel_case() {
        let list = BranchList {
            local: vec![
                local(
                    "main",
                    ONE,
                    true,
                    Some(upstream("origin", "main", false, 1, 2)),
                ),
                local("lone", TWO, false, None),
            ],
            remote: vec![remote("origin", "main", ONE)],
        };

        assert_eq!(
            serde_json::to_value(list).unwrap(),
            serde_json::json!({
                "local": [
                    { "name": "main", "tip": ONE, "head": true,
                      "upstream": { "remote": "origin", "name": "main", "gone": false, "ahead": 1, "behind": 2 } },
                    { "name": "lone", "tip": TWO, "head": false, "upstream": null },
                ],
                "remote": [{ "remote": "origin", "name": "main", "tip": ONE }],
            })
        );
        assert_eq!(
            serde_json::to_value(CheckedOut {
                branch: "feat/x".to_owned(),
                created: true,
                update: BranchUpdate::Unchanged,
            })
            .unwrap(),
            serde_json::json!({ "branch": "feat/x", "created": true, "update": { "kind": "unchanged" } })
        );
    }

    #[test]
    fn serializes_each_branch_update_with_its_kind() {
        assert_eq!(
            serde_json::to_value([
                BranchUpdate::FastForwarded {
                    from: ONE.to_owned(),
                    to: TWO.to_owned(),
                    commits: 2,
                },
                BranchUpdate::Diverged {
                    ahead: 1,
                    behind: 3,
                },
                BranchUpdate::FastForwardRefused {
                    details: "error: untracked files".to_owned(),
                },
            ])
            .unwrap(),
            serde_json::json!([
                { "kind": "fast-forwarded", "from": ONE, "to": TWO, "commits": 2 },
                { "kind": "diverged", "ahead": 1, "behind": 3 },
                { "kind": "fast-forward-refused", "details": "error: untracked files" },
            ])
        );
    }

    #[test]
    fn reads_the_two_counts_of_a_left_right_rev_list() {
        assert_eq!(parse_distance("1\t2\n").unwrap(), (1, 2));
        assert_eq!(parse_distance("0\t0\n").unwrap(), (0, 0));
        for unreadable in ["", "3\n", "a\t1\n", "1 2\n"] {
            assert_eq!(
                parse_distance(unreadable).unwrap_err().kind,
                GitErrorKind::Failed,
                "{unreadable:?}"
            );
        }
    }

    #[test]
    fn reads_checkout_targets_and_branch_starts() {
        let local: CheckoutTarget =
            serde_json::from_value(serde_json::json!({ "kind": "local", "name": "a" })).unwrap();
        let remote: CheckoutTarget = serde_json::from_value(
            serde_json::json!({ "kind": "remote", "remote": "origin", "name": "a" }),
        )
        .unwrap();
        let starts: Vec<BranchStart> = serde_json::from_value(serde_json::json!([
            { "kind": "head" },
            { "kind": "local", "name": "main" },
            { "kind": "remote", "remote": "origin", "name": "main" },
            { "kind": "commit", "sha": "abc1234" },
        ]))
        .unwrap();

        assert_eq!(
            local,
            CheckoutTarget::Local {
                name: "a".to_owned()
            }
        );
        assert_eq!(
            remote,
            CheckoutTarget::Remote {
                remote: "origin".to_owned(),
                name: "a".to_owned()
            }
        );
        assert_eq!(
            starts,
            [
                BranchStart::Head,
                BranchStart::Local {
                    name: "main".to_owned()
                },
                BranchStart::Remote {
                    remote: "origin".to_owned(),
                    name: "main".to_owned()
                },
                BranchStart::Commit {
                    sha: "abc1234".to_owned()
                },
            ]
        );
    }

    // Integration: real git in temporary folders.

    fn git() -> Git {
        Git::locate().unwrap()
    }

    fn rev(dir: &Path, revision: &str) -> String {
        git_in(dir, &["rev-parse", revision]).trim().to_owned()
    }

    fn head_name(dir: &Path) -> String {
        git_in(dir, &["symbolic-ref", "--short", "HEAD"])
            .trim()
            .to_owned()
    }

    fn local_target(name: &str) -> CheckoutTarget {
        CheckoutTarget::Local {
            name: name.to_owned(),
        }
    }

    fn remote_target(name: &str) -> CheckoutTarget {
        CheckoutTarget::Remote {
            remote: "origin".to_owned(),
            name: name.to_owned(),
        }
    }

    /// A clone whose origin also holds `feat/x`, one commit past `main`.
    fn clone_with_remote_feature(dir: &Path) -> PathBuf {
        let (_, clone) = origin_with_clone(dir);
        git_in(&clone, &["switch", "-q", "-c", "feat/x"]);
        commit_file(&clone, "x.txt", "x\n", "feature");
        git_in(&clone, &["push", "-q", "origin", "feat/x"]);
        git_in(&clone, &["switch", "-q", "main"]);
        git_in(&clone, &["branch", "-q", "-D", "feat/x"]);
        clone
    }

    #[test]
    fn lists_nothing_in_an_empty_repository() {
        let dir = tempfile::tempdir().unwrap();
        git_in(dir.path(), &["init", "-q"]);

        let list = list(&git(), dir.path()).unwrap();

        assert!(list.local.is_empty());
        assert!(list.remote.is_empty());
    }

    #[test]
    fn lists_distances_and_an_upstream_gone_after_a_prune() {
        let dir = tempfile::tempdir().unwrap();
        let (origin, clone) = origin_with_clone(dir.path());
        commit_file(&clone, "a.txt", "a\n", "ahead");
        git_in(&clone, &["switch", "-q", "-c", "doomed"]);
        git_in(&clone, &["push", "-q", "-u", "origin", "doomed"]);
        git_in(&origin, &["branch", "-q", "-D", "doomed"]);
        git_in(&clone, &["fetch", "-q", "--prune"]);
        git_in(&clone, &["switch", "-q", "--detach"]);

        let list = list(&git(), &clone).unwrap();

        let tip = rev(&clone, "HEAD");
        let origin_main = rev(&clone, "origin/main");
        assert_eq!(
            list.local,
            [
                local(
                    "doomed",
                    &tip,
                    false,
                    Some(upstream("origin", "doomed", true, 0, 0))
                ),
                local(
                    "main",
                    &tip,
                    false,
                    Some(upstream("origin", "main", false, 1, 0))
                ),
            ]
        );
        assert_eq!(list.remote, [remote("origin", "main", &origin_main)]);
    }

    #[test]
    fn marks_the_branch_head_points_at() {
        let dir = tempfile::tempdir().unwrap();
        let (_, clone) = origin_with_clone(dir.path());
        git_in(&clone, &["branch", "-q", "other"]);

        let list = list(&git(), &clone).unwrap();

        let heads: Vec<(&str, bool)> = list
            .local
            .iter()
            .map(|branch| (branch.name.as_str(), branch.head))
            .collect();
        assert_eq!(heads, [("main", true), ("other", false)]);
    }

    #[test]
    fn checks_out_a_local_branch() {
        let dir = tempfile::tempdir().unwrap();
        let (_, clone) = origin_with_clone(dir.path());
        git_in(&clone, &["branch", "-q", "other"]);

        let checked_out = checkout(&git(), &clone, &local_target("other")).unwrap();

        assert_eq!(
            checked_out,
            CheckedOut {
                branch: "other".to_owned(),
                created: false,
                update: BranchUpdate::Unchanged,
            }
        );
        assert_eq!(head_name(&clone), "other");
    }

    #[test]
    fn does_not_guess_a_missing_local_branch_from_a_remote_one() {
        let dir = tempfile::tempdir().unwrap();
        let clone = clone_with_remote_feature(dir.path());

        let error = checkout(&git(), &clone, &local_target("feat/x")).unwrap_err();

        assert_eq!(error.kind, GitErrorKind::NotFound);
        assert_eq!(head_name(&clone), "main");
    }

    #[test]
    fn refuses_to_check_out_an_invalid_name() {
        let dir = tempfile::tempdir().unwrap();
        let (_, clone) = origin_with_clone(dir.path());

        for name in ["-f", "a..b", "@{-1}", ""] {
            let error = checkout(&git(), &clone, &local_target(name)).unwrap_err();
            assert_eq!(error.kind, GitErrorKind::InvalidBranchName, "{name:?}");
        }
    }

    #[test]
    fn checks_out_a_remote_branch_into_a_new_tracking_branch() {
        let dir = tempfile::tempdir().unwrap();
        let clone = clone_with_remote_feature(dir.path());

        let checked_out = checkout(&git(), &clone, &remote_target("feat/x")).unwrap();

        assert_eq!(
            checked_out,
            CheckedOut {
                branch: "feat/x".to_owned(),
                created: true,
                update: BranchUpdate::Unchanged,
            }
        );
        assert_eq!(head_name(&clone), "feat/x");
        assert_eq!(
            git_in(&clone, &["rev-parse", "--abbrev-ref", "feat/x@{upstream}"]).trim(),
            "origin/feat/x"
        );
    }

    #[test]
    fn checks_out_a_remote_branch_through_the_branch_already_tracking_it() {
        let dir = tempfile::tempdir().unwrap();
        let clone = clone_with_remote_feature(dir.path());
        git_in(
            &clone,
            &["branch", "-q", "--track", "mine", "origin/feat/x"],
        );

        let checked_out = checkout(&git(), &clone, &remote_target("feat/x")).unwrap();

        assert_eq!(
            checked_out,
            CheckedOut {
                branch: "mine".to_owned(),
                created: false,
                update: BranchUpdate::Unchanged,
            }
        );
        assert_eq!(head_name(&clone), "mine");
    }

    /// `clone_with_remote_feature`, with a local `feat/x` tracking
    /// `origin/feat/x` but left at `main`, one commit behind it.
    fn clone_with_feature_behind(dir: &Path) -> PathBuf {
        let clone = clone_with_remote_feature(dir);
        git_in(&clone, &["branch", "-q", "feat/x", "main"]);
        git_in(
            &clone,
            &["branch", "-q", "--set-upstream-to=origin/feat/x", "feat/x"],
        );
        clone
    }

    #[test]
    fn fast_forwards_the_branch_tracking_a_remote_branch_it_is_behind() {
        let dir = tempfile::tempdir().unwrap();
        let clone = clone_with_feature_behind(dir.path());
        let from = rev(&clone, "feat/x");
        let to = rev(&clone, "origin/feat/x");

        let checked_out = checkout(&git(), &clone, &remote_target("feat/x")).unwrap();

        assert_eq!(
            checked_out,
            CheckedOut {
                branch: "feat/x".to_owned(),
                created: false,
                update: BranchUpdate::FastForwarded {
                    from,
                    to: to.clone(),
                    commits: 1
                },
            }
        );
        assert_eq!(head_name(&clone), "feat/x");
        assert_eq!(rev(&clone, "HEAD"), to);
        assert!(clone.join("x.txt").exists());
    }

    #[test]
    fn checks_out_a_diverged_tracking_branch_without_moving_it() {
        let dir = tempfile::tempdir().unwrap();
        let clone = clone_with_feature_behind(dir.path());
        git_in(&clone, &["switch", "-q", "feat/x"]);
        commit_file(&clone, "mine.txt", "mine\n", "mine");
        git_in(&clone, &["switch", "-q", "main"]);
        let before = rev(&clone, "feat/x");

        let checked_out = checkout(&git(), &clone, &remote_target("feat/x")).unwrap();

        assert_eq!(
            checked_out.update,
            BranchUpdate::Diverged {
                ahead: 1,
                behind: 1
            }
        );
        assert_eq!(head_name(&clone), "feat/x");
        assert_eq!(rev(&clone, "HEAD"), before);
    }

    #[test]
    fn leaves_a_tracking_branch_level_with_or_ahead_of_its_remote_unchanged() {
        let dir = tempfile::tempdir().unwrap();
        let clone = clone_with_remote_feature(dir.path());
        git_in(
            &clone,
            &["branch", "-q", "--track", "feat/x", "origin/feat/x"],
        );

        let level = checkout(&git(), &clone, &remote_target("feat/x")).unwrap();
        commit_file(&clone, "mine.txt", "mine\n", "mine");
        let tip = rev(&clone, "HEAD");
        git_in(&clone, &["switch", "-q", "main"]);
        let ahead = checkout(&git(), &clone, &remote_target("feat/x")).unwrap();

        assert_eq!(level.update, BranchUpdate::Unchanged);
        assert_eq!(ahead.update, BranchUpdate::Unchanged);
        assert_eq!(rev(&clone, "HEAD"), tip);
    }

    #[test]
    fn keeps_the_checkout_when_the_fast_forward_would_overwrite_files() {
        let dir = tempfile::tempdir().unwrap();
        let clone = clone_with_feature_behind(dir.path());
        // Untracked where the remote branch adds the file: the switch keeps
        // it, the fast-forward would overwrite it.
        fs::write(clone.join("x.txt"), "mine\n").unwrap();
        let before = rev(&clone, "feat/x");

        let checked_out = checkout(&git(), &clone, &remote_target("feat/x")).unwrap();

        let BranchUpdate::FastForwardRefused { details } = checked_out.update else {
            panic!("not refused: {:?}", checked_out.update);
        };
        assert!(details.contains("x.txt"), "{details}");
        assert_eq!(head_name(&clone), "feat/x");
        assert_eq!(rev(&clone, "HEAD"), before);
        assert_eq!(fs::read_to_string(clone.join("x.txt")).unwrap(), "mine\n");
    }

    #[test]
    fn checks_out_a_local_branch_behind_its_upstream_without_moving_it() {
        let dir = tempfile::tempdir().unwrap();
        let clone = clone_with_feature_behind(dir.path());
        let before = rev(&clone, "feat/x");

        let checked_out = checkout(&git(), &clone, &local_target("feat/x")).unwrap();

        assert_eq!(checked_out.update, BranchUpdate::Unchanged);
        assert_eq!(rev(&clone, "HEAD"), before);
    }

    #[test]
    fn refuses_a_remote_branch_whose_name_a_non_tracking_branch_holds() {
        let dir = tempfile::tempdir().unwrap();
        let clone = clone_with_remote_feature(dir.path());
        git_in(&clone, &["branch", "-q", "--no-track", "feat/x", "main"]);

        let error = checkout(&git(), &clone, &remote_target("feat/x")).unwrap_err();

        assert_eq!(error.kind, GitErrorKind::BranchExists);
        assert_eq!(head_name(&clone), "main");
    }

    #[test]
    fn reports_a_missing_remote_branch_as_not_found() {
        let dir = tempfile::tempdir().unwrap();
        let (_, clone) = origin_with_clone(dir.path());

        let error = checkout(&git(), &clone, &remote_target("nope")).unwrap_err();

        assert_eq!(error.kind, GitErrorKind::NotFound);
    }

    #[test]
    fn refuses_a_checkout_that_would_overwrite_local_changes() {
        let dir = tempfile::tempdir().unwrap();
        let (_, clone) = origin_with_clone(dir.path());
        commit_file(&clone, "f.txt", "one\n", "one");
        git_in(&clone, &["branch", "-q", "other"]);
        commit_file(&clone, "f.txt", "two\n", "two");
        fs::write(clone.join("f.txt"), "edited\n").unwrap();
        let before = rev(&clone, "HEAD");

        let error = checkout(&git(), &clone, &local_target("other")).unwrap_err();

        assert_eq!(error.kind, GitErrorKind::WouldOverwrite);
        assert!(error.details.unwrap().contains("f.txt"));
        assert_eq!(head_name(&clone), "main");
        assert_eq!(rev(&clone, "HEAD"), before);
    }

    #[test]
    fn checks_out_a_commit_as_a_detached_head() {
        let dir = tempfile::tempdir().unwrap();
        let (_, clone) = origin_with_clone(dir.path());
        let first = rev(&clone, "HEAD");
        commit_file(&clone, "f.txt", "one\n", "one");

        let detached = checkout_commit(&git(), &clone, &first[..7]).unwrap();

        assert_eq!(detached, first);
        assert_eq!(rev(&clone, "HEAD"), first);
        assert_eq!(head_branch(&git(), &clone).unwrap(), None);
    }

    #[test]
    fn refuses_to_check_out_what_is_no_commit_id() {
        let dir = tempfile::tempdir().unwrap();
        let (_, clone) = origin_with_clone(dir.path());

        for text in ["main", "-f", "HEAD~1", "0000000"] {
            let error = checkout_commit(&git(), &clone, text).unwrap_err();
            assert_eq!(error.kind, GitErrorKind::NotFound, "{text:?}");
        }
        assert_eq!(head_name(&clone), "main");
    }

    #[test]
    fn refuses_a_detached_checkout_that_would_overwrite_local_changes() {
        let dir = tempfile::tempdir().unwrap();
        let (_, clone) = origin_with_clone(dir.path());
        commit_file(&clone, "f.txt", "one\n", "one");
        let one = rev(&clone, "HEAD");
        commit_file(&clone, "f.txt", "two\n", "two");
        fs::write(clone.join("f.txt"), "edited\n").unwrap();
        let before = rev(&clone, "HEAD");

        let error = checkout_commit(&git(), &clone, &one).unwrap_err();

        assert_eq!(error.kind, GitErrorKind::WouldOverwrite);
        assert!(error.details.unwrap().contains("f.txt"));
        assert_eq!(head_name(&clone), "main");
        assert_eq!(rev(&clone, "HEAD"), before);
    }

    /// A clone of an origin, on `main`, with `feature` holding a commit
    /// that conflicts with one of `main`'s, merged and stopped on it.
    fn clone_with_a_stopped_merge(dir: &Path) -> PathBuf {
        let (_, clone) = origin_with_clone(dir);
        diverge(&clone, "f.txt", "ours\n", "theirs\n");
        git_stops(&clone, &["merge", "feature"]);
        clone
    }

    #[test]
    fn refuses_to_check_out_a_branch_while_a_merge_is_stopped_on_conflicts() {
        let dir = tempfile::tempdir().unwrap();
        let clone = clone_with_a_stopped_merge(dir.path());
        let before = rev(&clone, "HEAD");

        let error = checkout(&git(), &clone, &local_target("feature")).unwrap_err();

        assert_eq!(error.kind, GitErrorKind::OperationInProgress);
        assert_eq!(error.operation, Some(operation::Operation::Merge));
        assert_eq!(head_name(&clone), "main");
        assert_eq!(rev(&clone, "HEAD"), before);
        assert!(clone.join(".git/MERGE_HEAD").is_file());
    }

    #[test]
    fn refuses_to_check_out_a_remote_branch_while_a_merge_is_stopped() {
        let dir = tempfile::tempdir().unwrap();
        let (_, clone) = origin_with_clone(dir.path());
        diverge(&clone, "f.txt", "ours\n", "theirs\n");
        git_in(&clone, &["branch", "-q", "--no-track", "feat/x", "feature"]);
        git_in(&clone, &["push", "-q", "origin", "feat/x"]);
        git_in(&clone, &["branch", "-q", "-D", "feat/x"]);
        git_stops(&clone, &["merge", "feature"]);

        let error = checkout(&git(), &clone, &remote_target("feat/x")).unwrap_err();

        assert_eq!(error.kind, GitErrorKind::OperationInProgress);
        assert!(!local_branch_exists(&git(), &clone, "feat/x").unwrap());
        assert_eq!(head_name(&clone), "main");
    }

    #[test]
    fn refuses_a_detached_checkout_while_a_merge_is_stopped_on_conflicts() {
        let dir = tempfile::tempdir().unwrap();
        let clone = clone_with_a_stopped_merge(dir.path());
        let feature = rev(&clone, "feature");

        let error = checkout_commit(&git(), &clone, &feature).unwrap_err();

        assert_eq!(error.kind, GitErrorKind::OperationInProgress);
        assert_eq!(error.operation, Some(operation::Operation::Merge));
        assert_eq!(head_name(&clone), "main");
    }

    #[test]
    fn refuses_a_checkout_while_files_are_unmerged_without_an_operation() {
        let dir = tempfile::tempdir().unwrap();
        let clone = clone_with_a_stopped_merge(dir.path());
        // What a conflicted `stash pop` leaves: unmerged files, no merge.
        fs::remove_file(clone.join(".git/MERGE_HEAD")).unwrap();

        let error = checkout(&git(), &clone, &local_target("feature")).unwrap_err();

        assert_eq!(error.kind, GitErrorKind::UnmergedFiles);
        assert_eq!(error.operation, None);
        assert_eq!(head_name(&clone), "main");
    }

    #[test]
    fn reads_gits_own_refusal_to_leave_an_operation_or_an_unmerged_index() {
        let refused = |stderr: &str| GitOutput {
            success: false,
            stdout: String::new(),
            stderr: stderr.to_owned(),
        };

        let merging = switch_failure(
            &refused(
                "fatal: cannot switch branch while merging\nConsider \"git merge --quit\" or \"git worktree add\".\n",
            ),
            "feature",
        );
        let unmerged = switch_failure(
            &refused("error: you need to resolve your current index first\nf.txt: needs merge\n"),
            "feature",
        );

        assert_eq!(merging.kind, GitErrorKind::OperationInProgress);
        assert_eq!(unmerged.kind, GitErrorKind::UnmergedFiles);
        assert!(unmerged.details.unwrap().contains("needs merge"));
    }

    #[test]
    fn creates_branches_from_each_kind_of_start() {
        let dir = tempfile::tempdir().unwrap();
        let clone = clone_with_remote_feature(dir.path());
        let main = rev(&clone, "main");
        let feature = rev(&clone, "origin/feat/x");
        let starts = [
            ("from-head", BranchStart::Head, &main),
            (
                "from-local",
                BranchStart::Local {
                    name: "main".to_owned(),
                },
                &main,
            ),
            (
                "from-remote",
                BranchStart::Remote {
                    remote: "origin".to_owned(),
                    name: "feat/x".to_owned(),
                },
                &feature,
            ),
            (
                "from-commit",
                BranchStart::Commit {
                    sha: feature[..7].to_owned(),
                },
                &feature,
            ),
        ];

        for (name, start, expected) in &starts {
            create(&git(), &clone, name, start, false).unwrap();
            assert_eq!(&rev(&clone, name), *expected, "{name}");
        }
        assert_eq!(head_name(&clone), "main");
        // Made from a remote branch, it is a new line of work: no upstream.
        let upstream = git_in(&clone, &["config", "--get-regexp", "^branch\\."]);
        assert!(!upstream.contains("from-remote"), "{upstream}");
    }

    #[test]
    fn creates_a_branch_and_switches_to_it() {
        let dir = tempfile::tempdir().unwrap();
        let (_, clone) = origin_with_clone(dir.path());

        create(&git(), &clone, "feat/new", &BranchStart::Head, true).unwrap();

        assert_eq!(head_name(&clone), "feat/new");
    }

    #[test]
    fn refuses_an_invalid_or_taken_name_and_a_missing_start() {
        let dir = tempfile::tempdir().unwrap();
        let (_, clone) = origin_with_clone(dir.path());
        let missing_local = BranchStart::Local {
            name: "nope".to_owned(),
        };
        let revision_syntax = BranchStart::Local {
            name: "main~1".to_owned(),
        };
        let missing_commit = BranchStart::Commit {
            sha: "0000000".to_owned(),
        };
        let not_hex = BranchStart::Commit {
            sha: "HEAD".to_owned(),
        };

        let invalid = create(&git(), &clone, "bad name", &BranchStart::Head, false).unwrap_err();
        let taken = create(&git(), &clone, "main", &BranchStart::Head, false).unwrap_err();

        assert_eq!(invalid.kind, GitErrorKind::InvalidBranchName);
        assert!(invalid.details.unwrap().contains("not a valid branch name"));
        assert_eq!(taken.kind, GitErrorKind::BranchExists);
        for start in [missing_local, revision_syntax, missing_commit, not_hex] {
            let error = create(&git(), &clone, "new", &start, false).unwrap_err();
            assert_eq!(error.kind, GitErrorKind::NotFound, "{start:?}");
        }
    }

    #[test]
    fn refuses_to_create_from_an_unborn_head() {
        let dir = tempfile::tempdir().unwrap();
        git_in(dir.path(), &["init", "-q"]);

        let error = create(&git(), dir.path(), "x", &BranchStart::Head, false).unwrap_err();

        assert_eq!(error.kind, GitErrorKind::NotFound);
    }

    #[test]
    fn leaves_no_branch_behind_when_switching_to_it_is_refused() {
        let dir = tempfile::tempdir().unwrap();
        let (_, clone) = origin_with_clone(dir.path());
        commit_file(&clone, "f.txt", "one\n", "one");
        let older = rev(&clone, "HEAD");
        commit_file(&clone, "f.txt", "two\n", "two");
        fs::write(clone.join("f.txt"), "edited\n").unwrap();

        let start = BranchStart::Commit { sha: older };
        let error = create(&git(), &clone, "new", &start, true).unwrap_err();

        assert_eq!(error.kind, GitErrorKind::WouldOverwrite);
        assert_eq!(head_name(&clone), "main");
        assert!(git_in(&clone, &["branch", "--list", "new"]).is_empty());
    }

    #[test]
    fn deletes_a_merged_branch() {
        let dir = tempfile::tempdir().unwrap();
        let (_, clone) = origin_with_clone(dir.path());
        git_in(&clone, &["branch", "-q", "merged"]);

        delete(&git(), &clone, "merged", false).unwrap();

        assert!(git_in(&clone, &["branch", "--list", "merged"]).is_empty());
    }

    #[test]
    fn deletes_an_unmerged_branch_only_when_forced() {
        let dir = tempfile::tempdir().unwrap();
        let (_, clone) = origin_with_clone(dir.path());
        git_in(&clone, &["switch", "-q", "-c", "unmerged"]);
        commit_file(&clone, "u.txt", "u\n", "unmerged work");
        git_in(&clone, &["switch", "-q", "main"]);

        let error = delete(&git(), &clone, "unmerged", false).unwrap_err();
        assert_eq!(error.kind, GitErrorKind::NotFullyMerged);
        assert!(error.details.unwrap().contains("not fully merged"));

        delete(&git(), &clone, "unmerged", true).unwrap();
        assert!(git_in(&clone, &["branch", "--list", "unmerged"]).is_empty());
    }

    #[test]
    fn refuses_to_delete_the_current_or_a_missing_branch() {
        let dir = tempfile::tempdir().unwrap();
        let (_, clone) = origin_with_clone(dir.path());

        let current = delete(&git(), &clone, "main", true).unwrap_err();
        let missing = delete(&git(), &clone, "nope", false).unwrap_err();

        assert_eq!(current.kind, GitErrorKind::CurrentBranch);
        assert_eq!(missing.kind, GitErrorKind::NotFound);
    }

    #[test]
    fn refuses_to_delete_a_branch_checked_out_in_another_worktree() {
        let dir = tempfile::tempdir().unwrap();
        let (_, clone) = origin_with_clone(dir.path());
        let worktree = dir.path().join("worktree");
        git_in(
            &clone,
            &[
                "worktree",
                "add",
                "-q",
                "-b",
                "elsewhere",
                worktree.to_str().unwrap(),
            ],
        );

        let error = delete(&git(), &clone, "elsewhere", true).unwrap_err();

        assert_eq!(error.kind, GitErrorKind::CheckedOutElsewhere);
        assert_eq!(
            error.worktree.map(PathBuf::from),
            Some(worktree.canonicalize().unwrap())
        );
        assert!(!git_in(&clone, &["branch", "--list", "elsewhere"]).is_empty());
    }
}

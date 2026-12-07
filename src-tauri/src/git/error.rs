use std::fmt;

use serde::Serialize;

use super::operation::Operation;

/// Why a git operation failed, in words the front end maps to a translated
/// message or to a domain `Result`.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum GitErrorKind {
    /// The folder does not exist, or is not inside a work tree.
    NotARepository,
    /// No `git` executable was found.
    GitMissing,
    /// The remote refused the credentials, or none could be read without a
    /// prompt.
    AuthFailed,
    /// A clone's destination exists and is not an empty folder.
    DestinationExists,
    /// The URL names no repository git can reach.
    InvalidUrl,
    /// The remote host could not be reached.
    Network,
    /// The commit asked for does not exist in the repository, or the text
    /// given for it is not a commit id at all.
    NotFound,
    /// The remote refused a push that would lose its commits (non-fast-
    /// forward, or it holds work fetched by nobody here), or a
    /// force-with-lease whose expected tip is no longer the remote's.
    Rejected,
    /// A checkout refused because it would overwrite local changes or
    /// untracked files; git's stderr, in the details, lists them.
    WouldOverwrite,
    /// A branch of that name exists already, or checking out a remote
    /// branch would need a local branch whose name is taken by one that does
    /// not track it.
    BranchExists,
    /// `git check-ref-format --branch` refuses the name.
    InvalidBranchName,
    /// `git check-ref-format` refuses `refs/tags/<name>`, or the name starts
    /// with a dash.
    InvalidTagName,
    /// What is to be deleted on a remote is not there: a tag the remote
    /// does not hold.
    NotOnRemote,
    /// `git branch -d` refused a branch whose commits are not merged.
    NotFullyMerged,
    /// The branch to delete or update is checked out, here or in another
    /// worktree, or the branch to merge is the one checked out, which cannot
    /// be merged into itself.
    CurrentBranch,
    /// The branch to delete is checked out in another work tree of the
    /// repository; `worktree` names that work tree when the app knows it.
    CheckedOutElsewhere,
    /// A branch with no upstream cannot be pushed: there is no `origin`
    /// remote to push it to.
    NoRemote,
    /// A force push of `main` or `master`, which the app never sends.
    ProtectedBranch,
    /// A commit with nothing staged; amending is how to change only the
    /// message.
    NothingToCommit,
    /// An amend on a branch with no commit yet.
    NothingToAmend,
    /// A stash of a working copy with no change, tracked or untracked.
    NothingToStash,
    /// A pre-commit, prepare-commit-msg or commit-msg hook refused the
    /// commit; its output is in the details.
    HookFailed,
    /// Git does not know who commits: `user.name` or `user.email` is unset.
    IdentityUnknown,
    /// Files are left unmerged by a merge, a cherry-pick or a rebase: they
    /// must be resolved before anything is committed or staged here.
    UnmergedFiles,
    /// A fast-forward-only merge or pull whose branches have diverged, or a
    /// branch not checked out that the commits fetched would not just move
    /// forward.
    NotFastForward,
    /// A merge, pull, cherry-pick or checkout asked while a merge, a
    /// cherry-pick, a rebase or a revert is stopped in progress: it must be
    /// continued or aborted first.
    OperationInProgress,
    /// A pull of the branch checked out when it has no upstream, or when
    /// HEAD is detached or on a branch with no commit yet.
    NoUpstream,
    /// A continue, an abort or a file marked resolved while no operation is
    /// stopped in progress.
    NoOperation,
    /// A reset or a rewrite of the branch the UI showed checked out, after
    /// HEAD moved to another branch or was detached, or a rewrite whose
    /// branch moved while it was being written.
    HeadMoved,
    /// A rewrite of the history while HEAD is detached: there is no branch
    /// to move.
    DetachedHead,
    /// A rewrite of a commit that is not on the first-parent line of the
    /// branch checked out.
    NotOnBranch,
    /// A rewrite of a commit with a merge commit between it and HEAD, or of
    /// a merge commit: replaying merges is out of reach.
    MergeInRange,
    /// A drop or a move of a commit, which rebases, while tracked files
    /// have changes, staged or not: they must be committed first.
    DirtyWorkingTree,
    /// A drop of the root commit, or a move of a commit whose parent is
    /// the root or that is the root: what would be left has no base.
    RootCommit,
    /// `git worktree remove` refused a work tree with modified or untracked
    /// files; removing it anyway needs `--force`. Git's stderr is in the
    /// details.
    WorktreeDirty,
    /// Anything else; git's stderr says what.
    Failed,
}

/// Serialized to the front end as `{ kind, message, details }`: `message`
/// says what was attempted, `details` carries git's own stderr when there is
/// one, for the collapsible details area. An `operation-in-progress` also
/// carries `operation`, the one stopped, when the app knows it, so the
/// refusal can name it; the field is left out otherwise. A
/// `checked-out-elsewhere` likewise carries `worktree`, the root of the work
/// tree holding the branch, when the app knows it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct GitError {
    pub kind: GitErrorKind,
    pub message: String,
    pub details: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub operation: Option<Operation>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub worktree: Option<String>,
}

impl GitError {
    pub fn new(kind: GitErrorKind, message: impl Into<String>) -> Self {
        Self {
            kind,
            message: message.into(),
            details: None,
            operation: None,
            worktree: None,
        }
    }

    /// Names the work tree that holds the branch refused.
    pub fn with_worktree(mut self, worktree: impl Into<String>) -> Self {
        self.worktree = Some(worktree.into());
        self
    }

    /// Names the operation stopped in progress; `Operation::None` names none.
    pub fn with_operation(mut self, operation: Operation) -> Self {
        self.operation = (operation != Operation::None).then_some(operation);
        self
    }

    pub fn with_details(mut self, details: impl Into<String>) -> Self {
        let details = details.into();
        let trimmed = details.trim();
        self.details = (!trimmed.is_empty()).then(|| trimmed.to_owned());
        self
    }
}

impl fmt::Display for GitError {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(formatter, "{:?}: {}", self.kind, self.message)
    }
}

impl std::error::Error for GitError {}

// Matched against git's stderr under `LC_ALL=C`, so the wording is git's,
// ssh's and curl's English. Each list holds only phrases that name the cause
// unambiguously: a failure none of them matches stays `Failed`, with stderr
// in its details, rather than being guessed into the wrong message.
const NOT_A_REPOSITORY: &[&str] = &[
    "not a git repository",
    "this operation must be run in a work tree",
];
const AUTH_FAILED: &[&str] = &[
    "authentication failed",
    "permission denied (publickey",
    "could not read username",
    "could not read password",
    "terminal prompts disabled",
    "host key verification failed",
    "http basic: access denied",
    "the requested url returned error: 401",
    "the requested url returned error: 403",
];
const NETWORK: &[&str] = &[
    "could not resolve host",
    "could not resolve hostname",
    "connection refused",
    "connection timed out",
    "operation timed out",
    "network is unreachable",
    "failed to connect to",
    "connection reset by peer",
];
const INVALID_URL: &[&str] = &[
    "does not appear to be a git repository",
    "repository not found",
    // `fatal: repository '/a/path' does not exist`, for a local path.
    "' does not exist",
    // A scheme git has no transport for: `remote helper 'foo' aborted`.
    "remote helper",
    "the requested url returned error: 404",
];
const DESTINATION_EXISTS: &[&str] = &["already exists and is not an empty directory"];

/// The kind of a failed git command, read from its stderr. Credentials come
/// before the network: a refused login also mentions the host it reached.
pub fn classify_stderr(stderr: &str) -> GitErrorKind {
    let stderr = stderr.to_lowercase();
    let mentions = |phrases: &[&str]| phrases.iter().any(|phrase| stderr.contains(phrase));
    if mentions(NOT_A_REPOSITORY) {
        GitErrorKind::NotARepository
    } else if mentions(DESTINATION_EXISTS) {
        GitErrorKind::DestinationExists
    } else if mentions(AUTH_FAILED) {
        GitErrorKind::AuthFailed
    } else if mentions(NETWORK) {
        GitErrorKind::Network
    } else if mentions(INVALID_URL) {
        GitErrorKind::InvalidUrl
    } else {
        GitErrorKind::Failed
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn serializes_as_kind_message_and_details() {
        let error = GitError::new(GitErrorKind::AuthFailed, "clone failed")
            .with_details("fatal: Authentication failed\n");

        let json = serde_json::to_value(&error).unwrap();

        assert_eq!(
            json,
            serde_json::json!({
                "kind": "auth-failed",
                "message": "clone failed",
                "details": "fatal: Authentication failed",
            })
        );
    }

    #[test]
    fn serializes_the_operation_stopped_when_it_is_named() {
        let error = GitError::new(GitErrorKind::OperationInProgress, "checkout refused")
            .with_operation(Operation::CherryPick);
        let unnamed = GitError::new(GitErrorKind::OperationInProgress, "checkout refused")
            .with_operation(Operation::None);

        assert_eq!(
            serde_json::to_value(&error).unwrap(),
            serde_json::json!({
                "kind": "operation-in-progress",
                "message": "checkout refused",
                "details": null,
                "operation": "cherry-pick",
            })
        );
        assert_eq!(
            serde_json::to_value(&unnamed).unwrap().get("operation"),
            None
        );
    }

    #[test]
    fn serializes_the_worktree_holding_the_branch_when_it_is_named() {
        let error = GitError::new(GitErrorKind::CheckedOutElsewhere, "delete refused")
            .with_worktree("/repos/canopee-feat");
        let unnamed = GitError::new(GitErrorKind::CheckedOutElsewhere, "delete refused");

        assert_eq!(
            serde_json::to_value(&error).unwrap(),
            serde_json::json!({
                "kind": "checked-out-elsewhere",
                "message": "delete refused",
                "details": null,
                "worktree": "/repos/canopee-feat",
            })
        );
        assert_eq!(
            serde_json::to_value(&unnamed).unwrap().get("worktree"),
            None
        );
    }

    #[test]
    fn serializes_the_tag_kinds_in_kebab_case() {
        let json = serde_json::to_value([GitErrorKind::InvalidTagName, GitErrorKind::NotOnRemote])
            .unwrap();

        assert_eq!(
            json,
            serde_json::json!(["invalid-tag-name", "not-on-remote"])
        );
    }

    #[test]
    fn serializes_the_stash_kind_in_kebab_case() {
        let json = serde_json::to_value(GitErrorKind::NothingToStash).unwrap();

        assert_eq!(json, serde_json::json!("nothing-to-stash"));
    }

    #[test]
    fn serializes_a_missing_commit_as_not_found() {
        let json = serde_json::to_value(GitErrorKind::NotFound).unwrap();

        assert_eq!(json, serde_json::json!("not-found"));
    }

    #[test]
    fn serializes_the_branch_kinds_in_kebab_case() {
        let kinds = [
            GitErrorKind::Rejected,
            GitErrorKind::WouldOverwrite,
            GitErrorKind::BranchExists,
            GitErrorKind::InvalidBranchName,
            GitErrorKind::NotFullyMerged,
            GitErrorKind::CurrentBranch,
            GitErrorKind::CheckedOutElsewhere,
            GitErrorKind::NoRemote,
            GitErrorKind::ProtectedBranch,
            GitErrorKind::WorktreeDirty,
        ];

        let json = serde_json::to_value(kinds).unwrap();

        assert_eq!(
            json,
            serde_json::json!([
                "rejected",
                "would-overwrite",
                "branch-exists",
                "invalid-branch-name",
                "not-fully-merged",
                "current-branch",
                "checked-out-elsewhere",
                "no-remote",
                "protected-branch",
                "worktree-dirty",
            ])
        );
    }

    #[test]
    fn serializes_the_working_copy_kinds_in_kebab_case() {
        let kinds = [
            GitErrorKind::NothingToCommit,
            GitErrorKind::NothingToAmend,
            GitErrorKind::HookFailed,
            GitErrorKind::IdentityUnknown,
            GitErrorKind::UnmergedFiles,
        ];

        let json = serde_json::to_value(kinds).unwrap();

        assert_eq!(
            json,
            serde_json::json!([
                "nothing-to-commit",
                "nothing-to-amend",
                "hook-failed",
                "identity-unknown",
                "unmerged-files",
            ])
        );
    }

    #[test]
    fn serializes_the_integration_kinds_in_kebab_case() {
        let kinds = [
            GitErrorKind::NotFastForward,
            GitErrorKind::OperationInProgress,
            GitErrorKind::NoUpstream,
            GitErrorKind::NoOperation,
            GitErrorKind::HeadMoved,
            GitErrorKind::DetachedHead,
            GitErrorKind::NotOnBranch,
            GitErrorKind::MergeInRange,
            GitErrorKind::DirtyWorkingTree,
            GitErrorKind::RootCommit,
        ];

        let json = serde_json::to_value(kinds).unwrap();

        assert_eq!(
            json,
            serde_json::json!([
                "not-fast-forward",
                "operation-in-progress",
                "no-upstream",
                "no-operation",
                "head-moved",
                "detached-head",
                "not-on-branch",
                "merge-in-range",
                "dirty-working-tree",
                "root-commit",
            ])
        );
    }

    #[test]
    fn leaves_details_out_when_stderr_is_blank() {
        let error = GitError::new(GitErrorKind::Failed, "x").with_details("  \n");

        assert_eq!(error.details, None);
    }

    #[test]
    fn reads_a_folder_outside_any_repository() {
        let stderr = "fatal: not a git repository (or any of the parent directories): .git\n";

        assert_eq!(classify_stderr(stderr), GitErrorKind::NotARepository);
    }

    #[test]
    fn reads_a_bare_repository_as_no_work_tree() {
        let stderr = "fatal: this operation must be run in a work tree\n";

        assert_eq!(classify_stderr(stderr), GitErrorKind::NotARepository);
    }

    #[test]
    fn reads_refused_https_credentials() {
        let stderr = "remote: Invalid username or token.\nfatal: Authentication failed for 'https://github.com/o/r.git/'\n";

        assert_eq!(classify_stderr(stderr), GitErrorKind::AuthFailed);
    }

    #[test]
    fn reads_missing_https_credentials_without_a_prompt() {
        let stderr =
            "fatal: could not read Username for 'https://github.com': terminal prompts disabled\n";

        assert_eq!(classify_stderr(stderr), GitErrorKind::AuthFailed);
    }

    #[test]
    fn reads_a_refused_ssh_key() {
        let stderr = "git@github.com: Permission denied (publickey).\nfatal: Could not read from remote repository.\n";

        assert_eq!(classify_stderr(stderr), GitErrorKind::AuthFailed);
    }

    #[test]
    fn reads_an_unknown_host_as_the_network() {
        let stderr = "fatal: unable to access 'https://nowhere.invalid/r.git/': Could not resolve host: nowhere.invalid\n";

        assert_eq!(classify_stderr(stderr), GitErrorKind::Network);
    }

    #[test]
    fn reads_an_unreachable_ssh_host_as_the_network() {
        let stderr = "ssh: connect to host example.com port 22: Connection refused\nfatal: Could not read from remote repository.\n";

        assert_eq!(classify_stderr(stderr), GitErrorKind::Network);
    }

    #[test]
    fn reads_a_path_that_holds_no_repository_as_an_invalid_url() {
        let stderr = "fatal: '/tmp/nothing' does not appear to be a git repository\nfatal: Could not read from remote repository.\n";

        assert_eq!(classify_stderr(stderr), GitErrorKind::InvalidUrl);
    }

    #[test]
    fn reads_a_missing_remote_repository_as_an_invalid_url() {
        let stderr = "remote: Repository not found.\nfatal: repository 'https://github.com/o/nope.git/' not found\n";

        assert_eq!(classify_stderr(stderr), GitErrorKind::InvalidUrl);
    }

    #[test]
    fn reads_a_missing_local_path_as_an_invalid_url() {
        let stderr = "fatal: repository '/tmp/nothing' does not exist\n";

        assert_eq!(classify_stderr(stderr), GitErrorKind::InvalidUrl);
    }

    #[test]
    fn reads_an_unknown_scheme_as_an_invalid_url() {
        let stderr = "git: 'remote-foo' is not a git command. See 'git --help'.\nfatal: remote helper 'foo' aborted session\n";

        assert_eq!(classify_stderr(stderr), GitErrorKind::InvalidUrl);
    }

    #[test]
    fn reads_a_destination_git_refused() {
        let stderr =
            "fatal: destination path 'repo' already exists and is not an empty directory.\n";

        assert_eq!(classify_stderr(stderr), GitErrorKind::DestinationExists);
    }

    #[test]
    fn leaves_anything_else_as_a_plain_failure() {
        let stderr = "fatal: early EOF\nfatal: index-pack failed\n";

        assert_eq!(classify_stderr(stderr), GitErrorKind::Failed);
    }
}

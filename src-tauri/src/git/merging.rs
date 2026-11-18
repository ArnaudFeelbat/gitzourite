//! Merging a branch into the one checked out: a merge commit, a squash, or
//! a fast-forward.

use std::fs;
use std::path::Path;

use serde::{Deserialize, Serialize};

use super::branches;
use super::committing::{self, CommitMessage};
use super::error::{GitError, GitErrorKind};
use super::integration::{self, NO_EDITOR, Outcome};
use super::operation;
use super::runner::{Git, Reach};

/// Where `merge --squash` leaves the message `git commit` will use.
const SQUASH_MSG: &str = "SQUASH_MSG";

/// The branch to merge into the one checked out.
#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(tag = "kind", rename_all = "kebab-case")]
pub enum MergeSource {
    Local { name: String },
    Remote { remote: String, name: String },
}

/// How the branch is merged.
#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(tag = "kind", rename_all = "kebab-case")]
pub enum MergeMode {
    /// Always a commit with two parents, even when a fast-forward was
    /// possible.
    MergeCommit,
    /// The source's changes as one commit with one parent, with `message`.
    Squash { message: CommitMessage },
    /// Moves the branch forward, only when it has no commit of its own.
    FastForward,
}

/// What merging the source would bring in, for the merge dialog.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MergePreview {
    /// The commits the source has that HEAD lacks.
    pub commits: u32,
    /// Whether a fast-forward is possible: there is something to bring in,
    /// and HEAD has no commit of its own.
    pub fast_forward: bool,
}

/// What merging `source` into the branch checked out would bring in.
pub fn preview(git: &Git, dir: &Path, source: &MergeSource) -> Result<MergePreview, GitError> {
    let reference = source_ref(git, dir, source)?;
    let head = integration::head_sha(git, dir)?;
    let range = format!("^{head}");
    let stdout = git.run(
        dir,
        [
            "rev-list",
            "--count",
            "--end-of-options",
            reference.as_str(),
            range.as_str(),
        ],
        Reach::Local,
    )?;
    let commits = stdout.trim().parse().map_err(|_| {
        GitError::new(
            GitErrorKind::Failed,
            format!("git rev-list printed {stdout:?} for a count"),
        )
    })?;
    let fast_forward = commits > 0 && integration::is_ancestor(git, dir, &head, &reference)?;
    Ok(MergePreview {
        commits,
        fast_forward,
    })
}

/// Merges `source` into the branch checked out. A source HEAD already
/// holds is `UpToDate` without running the merge; a merge that stops on
/// conflicts is `Conflicted`, and in progress until continued or aborted.
pub fn merge(
    git: &Git,
    dir: &Path,
    source: &MergeSource,
    mode: &MergeMode,
) -> Result<Outcome, GitError> {
    if let MergeMode::Squash { message } = mode
        && message.summary.trim().is_empty()
    {
        return Err(GitError::new(
            GitErrorKind::Failed,
            "a squash needs a summary",
        ));
    }
    let reference = source_ref(git, dir, source)?;
    let head = integration::head_sha(git, dir)?;
    operation::require_idle(git, dir)?;
    if integration::is_ancestor(git, dir, &reference, &head)? {
        return Ok(Outcome::UpToDate);
    }
    // `--no-autostash`: a `merge.autoStash` setting would stash local
    // changes and could stop on them afterwards; they are refused instead.
    match mode {
        MergeMode::MergeCommit => {
            let title = merge_title(source);
            let output = git.output_with_env(
                dir,
                [
                    "merge",
                    "--no-ff",
                    "--no-edit",
                    "--no-autostash",
                    "-m",
                    title.as_str(),
                    "--end-of-options",
                    reference.as_str(),
                ],
                Reach::Local,
                NO_EDITOR,
            )?;
            integration::finish(git, dir, &output, "merge")
        }
        MergeMode::FastForward => {
            let output = git.output_with_env(
                dir,
                [
                    "merge",
                    "--ff-only",
                    "--no-autostash",
                    "--end-of-options",
                    reference.as_str(),
                ],
                Reach::Local,
                NO_EDITOR,
            )?;
            integration::finish(git, dir, &output, "merge --ff-only")
        }
        MergeMode::Squash { message } => squash(git, dir, &reference, message),
    }
}

/// `merge --squash` stages the source's changes without committing them;
/// they are then committed as `committing::commit` commits, hooks included.
/// Stopped on conflicts, SQUASH_MSG is given the user's message, which the
/// continue commits.
fn squash(
    git: &Git,
    dir: &Path,
    reference: &str,
    message: &CommitMessage,
) -> Result<Outcome, GitError> {
    let output = git.output_with_env(
        dir,
        [
            "merge",
            "--squash",
            "--no-autostash",
            "--end-of-options",
            reference,
        ],
        Reach::Local,
        NO_EDITOR,
    )?;
    if !output.success {
        let outcome = integration::stopped(git, dir, &output, "merge --squash")?;
        let path = operation::git_path(git, dir, SQUASH_MSG)?;
        fs::write(&path, squash_message(message)).map_err(|error| {
            GitError::new(
                GitErrorKind::Failed,
                format!("{} could not be written: {error}", path.display()),
            )
        })?;
        return Ok(outcome);
    }
    match committing::commit(git, dir, message, false) {
        Ok(committed) => Ok(Outcome::Done {
            head: committed.sha,
        }),
        // The changes were all there already: nothing is left in progress.
        Err(error) if error.kind == GitErrorKind::NothingToCommit => {
            operation::remove_state_file(git, dir, SQUASH_MSG)?;
            Err(error)
        }
        // A hook refused: the changes stay staged with SQUASH_MSG, which
        // reads as a squash merge to continue or abort.
        Err(error) => Err(error),
    }
}

/// The message as `committing::commit` writes it: the summary, then the
/// description after a blank line.
fn squash_message(message: &CommitMessage) -> String {
    let summary = message.summary.trim();
    match message.description.as_deref().map(str::trim) {
        Some(description) if !description.is_empty() => {
            format!("{summary}\n\n{description}\n")
        }
        _ => format!("{summary}\n"),
    }
}

/// The merge commit's message, worded as git words it for a branch named
/// short. Git would print the full ref the merge is given (`Merge branch
/// 'refs/heads/x'`), and the short name is never given: a tag of the same
/// name would win over the branch.
fn merge_title(source: &MergeSource) -> String {
    match source {
        MergeSource::Local { name } => format!("Merge branch '{name}'"),
        MergeSource::Remote { remote, name } => {
            format!("Merge remote-tracking branch '{remote}/{name}'")
        }
    }
}

/// The source's full ref, checked to exist, and refused when it is the
/// branch checked out: a branch cannot be merged into itself.
fn source_ref(git: &Git, dir: &Path, source: &MergeSource) -> Result<String, GitError> {
    match source {
        MergeSource::Local { name } => {
            let reference = integration::local_branch_ref(git, dir, name)?;
            if branches::head_branch(git, dir)?.as_deref() == Some(name.as_str()) {
                return Err(GitError::new(
                    GitErrorKind::CurrentBranch,
                    format!("{name} is the branch checked out"),
                ));
            }
            Ok(reference)
        }
        MergeSource::Remote { remote, name } => {
            integration::remote_branch_ref(git, dir, remote, name)
        }
    }
}

#[cfg(test)]
mod tests {
    use std::os::unix::fs::PermissionsExt;

    use super::super::testing::{
        commit_file, diverge, git_in, git_stops, origin_with_clone, repository, rev_parse,
    };
    use super::*;
    use crate::git::operation::State;

    fn git() -> Git {
        Git::locate().unwrap()
    }

    fn local(name: &str) -> MergeSource {
        MergeSource::Local {
            name: name.to_owned(),
        }
    }

    fn squash_mode(summary: &str, description: Option<&str>) -> MergeMode {
        MergeMode::Squash {
            message: CommitMessage {
                summary: summary.to_owned(),
                description: description.map(str::to_owned),
            },
        }
    }

    fn parents(dir: &Path) -> usize {
        git_in(dir, &["log", "-1", "--format=%P"])
            .split_whitespace()
            .count()
    }

    fn head_message(dir: &Path) -> String {
        git_in(dir, &["log", "-1", "--format=%B"])
            .trim_end()
            .to_owned()
    }

    /// `feature` with one commit ahead of `main`, checked out on `main`.
    fn ahead(dir: &Path) -> std::path::PathBuf {
        let repo = repository(dir);
        git_in(&repo, &["switch", "-q", "-c", "feature"]);
        commit_file(&repo, "feature.txt", "feature\n", "feature");
        git_in(&repo, &["switch", "-q", "main"]);
        repo
    }

    #[test]
    fn deserializes_sources_and_modes_from_their_kind() {
        let sources: Vec<MergeSource> = serde_json::from_value(serde_json::json!([
            { "kind": "local", "name": "feat/x" },
            { "kind": "remote", "remote": "origin", "name": "feat/x" },
        ]))
        .unwrap();
        let modes: Vec<MergeMode> = serde_json::from_value(serde_json::json!([
            { "kind": "merge-commit" },
            { "kind": "squash", "message": { "summary": "S", "description": null } },
            { "kind": "fast-forward" },
        ]))
        .unwrap();

        assert_eq!(
            sources,
            [
                local("feat/x"),
                MergeSource::Remote {
                    remote: "origin".to_owned(),
                    name: "feat/x".to_owned(),
                },
            ]
        );
        assert_eq!(
            modes,
            [
                MergeMode::MergeCommit,
                squash_mode("S", None),
                MergeMode::FastForward,
            ]
        );
    }

    #[test]
    fn serializes_a_preview_in_camel_case() {
        let preview = MergePreview {
            commits: 2,
            fast_forward: true,
        };

        assert_eq!(
            serde_json::to_value(preview).unwrap(),
            serde_json::json!({ "commits": 2, "fastForward": true })
        );
    }

    #[test]
    fn previews_a_fast_forward_and_a_diverged_branch() {
        let dir = tempfile::tempdir().unwrap();
        let repo = ahead(dir.path());

        let possible = preview(&git(), &repo, &local("feature")).unwrap();
        commit_file(&repo, "main.txt", "main\n", "main");
        let diverged = preview(&git(), &repo, &local("feature")).unwrap();
        git_in(&repo, &["merge", "-q", "--no-edit", "feature"]);
        let merged = preview(&git(), &repo, &local("feature")).unwrap();

        assert_eq!(
            possible,
            MergePreview {
                commits: 1,
                fast_forward: true
            }
        );
        assert_eq!(
            diverged,
            MergePreview {
                commits: 1,
                fast_forward: false
            }
        );
        assert_eq!(
            merged,
            MergePreview {
                commits: 0,
                fast_forward: false
            }
        );
    }

    #[test]
    fn refuses_to_preview_the_branch_checked_out_or_on_an_unborn_branch() {
        let dir = tempfile::tempdir().unwrap();
        let repo = ahead(dir.path());
        let unborn = dir.path().join("unborn");
        git_in(dir.path(), &["init", "-q", unborn.to_str().unwrap()]);
        git_in(
            &unborn,
            &["fetch", "-q", repo.to_str().unwrap(), "feature:feature"],
        );

        let current = preview(&git(), &repo, &local("main")).unwrap_err();
        let empty = preview(&git(), &unborn, &local("feature")).unwrap_err();

        assert_eq!(current.kind, GitErrorKind::CurrentBranch);
        assert_eq!(empty.kind, GitErrorKind::Failed);
    }

    #[test]
    fn merges_with_a_commit_of_two_parents_even_when_it_could_fast_forward() {
        let dir = tempfile::tempdir().unwrap();
        let repo = ahead(dir.path());

        let outcome = merge(&git(), &repo, &local("feature"), &MergeMode::MergeCommit).unwrap();

        assert_eq!(
            outcome,
            Outcome::Done {
                head: rev_parse(&repo, "HEAD")
            }
        );
        assert_eq!(parents(&repo), 2);
        assert_eq!(head_message(&repo), "Merge branch 'feature'");
    }

    #[test]
    fn merges_a_remote_branch() {
        let dir = tempfile::tempdir().unwrap();
        let (_, clone) = origin_with_clone(dir.path());
        super::super::testing::configure(&clone);
        git_in(&clone, &["switch", "-q", "-c", "feat/x"]);
        commit_file(&clone, "x.txt", "x\n", "x");
        git_in(&clone, &["push", "-q", "origin", "feat/x"]);
        git_in(&clone, &["switch", "-q", "main"]);
        git_in(&clone, &["branch", "-q", "-D", "feat/x"]);
        let source = MergeSource::Remote {
            remote: "origin".to_owned(),
            name: "feat/x".to_owned(),
        };

        let outcome = merge(&git(), &clone, &source, &MergeMode::MergeCommit).unwrap();

        assert!(matches!(outcome, Outcome::Done { .. }));
        assert_eq!(
            head_message(&clone),
            "Merge remote-tracking branch 'origin/feat/x'"
        );
    }

    #[test]
    fn reads_a_branch_already_merged_as_up_to_date() {
        let dir = tempfile::tempdir().unwrap();
        let repo = ahead(dir.path());
        git_in(&repo, &["merge", "-q", "feature"]);
        let before = rev_parse(&repo, "HEAD");

        for mode in [
            MergeMode::MergeCommit,
            MergeMode::FastForward,
            squash_mode("x", None),
        ] {
            let outcome = merge(&git(), &repo, &local("feature"), &mode).unwrap();

            assert_eq!(outcome, Outcome::UpToDate);
        }
        assert_eq!(rev_parse(&repo, "HEAD"), before);
    }

    #[test]
    fn fast_forwards_only_when_possible() {
        let dir = tempfile::tempdir().unwrap();
        let repo = ahead(dir.path());
        let done = merge(&git(), &repo, &local("feature"), &MergeMode::FastForward).unwrap();
        let feature = rev_parse(&repo, "feature");
        commit_file(&repo, "main.txt", "main\n", "main");
        git_in(&repo, &["switch", "-q", "feature"]);
        commit_file(&repo, "more.txt", "more\n", "more");
        git_in(&repo, &["switch", "-q", "main"]);

        let refused = merge(&git(), &repo, &local("feature"), &MergeMode::FastForward).unwrap_err();

        assert_eq!(done, Outcome::Done { head: feature });
        assert_eq!(refused.kind, GitErrorKind::NotFastForward);
        assert!(
            refused
                .details
                .unwrap()
                .contains("Not possible to fast-forward")
        );
    }

    #[test]
    fn squashes_into_one_commit_with_the_message_given() {
        let dir = tempfile::tempdir().unwrap();
        let repo = ahead(dir.path());
        let before = rev_parse(&repo, "HEAD");

        let outcome = merge(
            &git(),
            &repo,
            &local("feature"),
            &squash_mode(" Squash feature ", Some("# Kept\n\nBody.")),
        )
        .unwrap();

        assert_eq!(
            outcome,
            Outcome::Done {
                head: rev_parse(&repo, "HEAD")
            }
        );
        assert_eq!(rev_parse(&repo, "HEAD~1"), before);
        assert_eq!(parents(&repo), 1);
        assert_eq!(head_message(&repo), "Squash feature\n\n# Kept\n\nBody.");
        assert_eq!(operation::state(&git(), &repo).unwrap(), State::Idle);
    }

    #[test]
    fn squashes_nothing_when_the_changes_are_there_already() {
        let dir = tempfile::tempdir().unwrap();
        let repo = ahead(dir.path());
        // A commit of main's own first, so the copy differs from the
        // original: same tree, parent and second would make the same sha.
        commit_file(&repo, "main.txt", "main\n", "main");
        git_in(&repo, &["cherry-pick", "feature"]);

        let error = merge(&git(), &repo, &local("feature"), &squash_mode("x", None)).unwrap_err();

        assert_eq!(error.kind, GitErrorKind::NothingToCommit);
        assert_eq!(operation::state(&git(), &repo).unwrap(), State::Idle);
    }

    #[test]
    fn leaves_a_squash_a_hook_refused_in_progress() {
        let dir = tempfile::tempdir().unwrap();
        let repo = ahead(dir.path());
        let hook = repo.join(".git/hooks/pre-commit");
        fs::write(&hook, "#!/bin/sh\necho 'no' >&2\nexit 1\n").unwrap();
        fs::set_permissions(&hook, fs::Permissions::from_mode(0o755)).unwrap();

        let error = merge(&git(), &repo, &local("feature"), &squash_mode("x", None)).unwrap_err();

        assert_eq!(error.kind, GitErrorKind::HookFailed);
        assert_eq!(operation::state(&git(), &repo).unwrap(), State::SquashMerge);
    }

    #[test]
    fn stops_a_squash_on_conflicts_with_the_message_given() {
        let dir = tempfile::tempdir().unwrap();
        let repo = repository(dir.path());
        diverge(&repo, "shared.txt", "ours\n", "theirs\n");

        let outcome = merge(
            &git(),
            &repo,
            &local("feature"),
            &squash_mode("Squash", Some("Body.")),
        )
        .unwrap();

        let Outcome::Conflicted { conflicts } = outcome else {
            panic!("the squash did not stop on conflicts");
        };
        assert_eq!(conflicts.len(), 1);
        assert_eq!(conflicts[0].path, "shared.txt");
        assert_eq!(operation::state(&git(), &repo).unwrap(), State::SquashMerge);
        assert_eq!(
            fs::read_to_string(repo.join(".git/SQUASH_MSG")).unwrap(),
            "Squash\n\nBody.\n"
        );
    }

    #[test]
    fn stops_a_merge_on_conflicts() {
        let dir = tempfile::tempdir().unwrap();
        let repo = repository(dir.path());
        diverge(&repo, "shared.txt", "ours\n", "theirs\n");

        let outcome = merge(&git(), &repo, &local("feature"), &MergeMode::MergeCommit).unwrap();

        assert_eq!(
            outcome,
            Outcome::Conflicted {
                conflicts: vec![crate::git::status::Conflict {
                    path: "shared.txt".to_owned(),
                    kind: crate::git::status::ConflictKind::BothModified,
                }],
            }
        );
        assert_eq!(operation::state(&git(), &repo).unwrap(), State::Merge);
    }

    #[test]
    fn refuses_to_overwrite_local_changes() {
        let dir = tempfile::tempdir().unwrap();
        let repo = repository(dir.path());
        diverge(&repo, "shared.txt", "ours\n", "theirs\n");
        fs::write(repo.join("shared.txt"), "dirty\n").unwrap();

        let error = merge(&git(), &repo, &local("feature"), &MergeMode::MergeCommit).unwrap_err();

        assert_eq!(error.kind, GitErrorKind::WouldOverwrite);
        assert!(error.details.unwrap().contains("shared.txt"));
        assert_eq!(operation::state(&git(), &repo).unwrap(), State::Idle);
    }

    #[test]
    fn refuses_to_merge_while_an_operation_is_in_progress() {
        let dir = tempfile::tempdir().unwrap();
        let repo = repository(dir.path());
        diverge(&repo, "shared.txt", "ours\n", "theirs\n");
        git_in(&repo, &["branch", "other", "feature"]);
        git_stops(&repo, &["merge", "feature"]);

        let error = merge(&git(), &repo, &local("other"), &MergeMode::MergeCommit).unwrap_err();

        assert_eq!(error.kind, GitErrorKind::OperationInProgress);
    }

    #[test]
    fn refuses_to_merge_the_branch_checked_out_or_one_that_does_not_exist() {
        let dir = tempfile::tempdir().unwrap();
        let repo = ahead(dir.path());

        let current = merge(&git(), &repo, &local("main"), &MergeMode::MergeCommit).unwrap_err();
        let missing = merge(&git(), &repo, &local("nope"), &MergeMode::MergeCommit).unwrap_err();
        let invalid = merge(&git(), &repo, &local("+main"), &MergeMode::MergeCommit).unwrap_err();
        let blank = merge(&git(), &repo, &local("feature"), &squash_mode(" ", None)).unwrap_err();

        assert_eq!(current.kind, GitErrorKind::CurrentBranch);
        assert_eq!(missing.kind, GitErrorKind::NotFound);
        assert_eq!(invalid.kind, GitErrorKind::InvalidBranchName);
        assert_eq!(blank.kind, GitErrorKind::Failed);
    }
}

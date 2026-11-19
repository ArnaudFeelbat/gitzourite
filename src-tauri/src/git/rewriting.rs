//! Rewriting the history of the branch checked out: which commits may be
//! rewritten, and editing a message without an interactive rebase, the
//! commits from the one reworded up to HEAD written again as objects, then
//! the branch moved to the last of them. The index and the work tree are
//! never touched, so what is staged or changed stays. Dropping and moving a
//! commit change trees, so they rebase: `rebasing.rs`.

use std::path::Path;

use serde::Serialize;

use super::branches::{self, LOCAL_BRANCH_PREFIX};
use super::commit;
use super::committing::{self, CommitMessage};
use super::error::{GitError, GitErrorKind, classify_stderr};
use super::integration;
use super::operation;
use super::runner::{Git, Reach};

/// What the branch's reflog says moved it.
const REWORD_REFLOG: &str = "reword";

/// The header lines of a signature: a rewritten commit's content changes,
/// so its signature would no longer hold. Rebase drops them too.
const SIGNATURE_HEADERS: &[&[u8]] = &[b"gpgsig ", b"gpgsig-sha256 "];

/// A commit of the branch checked out that may be rewritten: its message
/// edited, the commit dropped or moved.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RewriteTarget {
    /// The whole message, in UTF-8, without its trailing newlines.
    pub message: String,
    /// A remote-tracking branch holds it: publishing the rewrite needs a
    /// force push.
    pub pushed: bool,
}

/// The message of the commit `text` (a full id or a unique prefix), when it
/// may be rewritten: HEAD is on a branch, the commit is on that branch's
/// first-parent line with no merge between it and HEAD, and nothing is
/// stopped in progress. Each refusal is typed.
pub fn rewrite_target(git: &Git, dir: &Path, text: &str) -> Result<RewriteTarget, GitError> {
    checked_out_branch(git, dir)?;
    let sha = commit::resolve(git, dir, text)?;
    rewritable_line(git, dir, &sha)?;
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
    Ok(RewriteTarget {
        message: message.trim_end_matches(['\n', '\0']).to_owned(),
        pushed: !pushed.trim().is_empty(),
    })
}

/// Gives the commit `text` of `branch`, which must be the branch checked
/// out, the message `message`, and answers the branch's new tip.
///
/// The commits after it are written again with their own tree, author and
/// message, on top of the new one; their committer is whoever commits here
/// now, as with a rebase. No hook runs. The branch moves only if it still
/// points where it did when the rewrite started (`head-moved` otherwise).
pub fn reword(
    git: &Git,
    dir: &Path,
    branch: &str,
    text: &str,
    message: &CommitMessage,
) -> Result<String, GitError> {
    require_checked_out(git, dir, branch)?;
    let sha = commit::resolve(git, dir, text)?;
    let line = rewritable_line(git, dir, &sha)?;
    let Some(old_tip) = line.first() else {
        return Err(GitError::new(GitErrorKind::Failed, "nothing to rewrite"));
    };
    let new_message = cleaned_message(git, dir, message)?;
    let committer = committer_ident(git, dir)?;
    let mut parent: Option<String> = None;
    // Oldest first: the commit reworded, then each of its descendants on top
    // of the one written before it.
    for original in line.iter().rev() {
        let raw = git.run_bytes(dir, ["cat-file", "commit", original.as_str()], Reach::Local)?;
        let replaced = (original == &sha).then_some(new_message.as_bytes());
        let object = rewritten(&raw, parent.as_deref(), &committer, replaced)?;
        let written = git.run_with_input(
            dir,
            ["hash-object", "-t", "commit", "-w", "--stdin"],
            &object,
        )?;
        parent = Some(written.trim().to_owned());
    }
    let Some(new_tip) = parent else {
        return Err(GitError::new(GitErrorKind::Failed, "nothing was rewritten"));
    };
    move_branch(git, dir, branch, &new_tip, old_tip)?;
    Ok(new_tip)
}

/// Refuses as `HeadMoved` once HEAD left `branch`, the branch the person
/// saw checked out: another branch is never rewritten in its place.
pub(super) fn require_checked_out(git: &Git, dir: &Path, branch: &str) -> Result<(), GitError> {
    if branches::head_branch(git, dir)?.as_deref() == Some(branch) {
        return Ok(());
    }
    Err(GitError::new(
        GitErrorKind::HeadMoved,
        format!("HEAD is no longer on {branch}"),
    ))
}

/// The branch checked out, or `DetachedHead`.
fn checked_out_branch(git: &Git, dir: &Path) -> Result<String, GitError> {
    branches::head_branch(git, dir)?.ok_or_else(|| {
        GitError::new(
            GitErrorKind::DetachedHead,
            "HEAD is detached: there is no branch to rewrite",
        )
    })
}

/// The commits from HEAD down to `sha` on HEAD's first-parent line, HEAD
/// first, when none is a merge and nothing is stopped in progress.
pub(super) fn rewritable_line(git: &Git, dir: &Path, sha: &str) -> Result<Vec<String>, GitError> {
    operation::require_idle(git, dir)?;
    let head = integration::head_sha(git, dir)?;
    if !integration::is_ancestor(git, dir, sha, &head)? {
        return Err(not_on_branch(sha));
    }
    // Excluding the commit's parents stops the walk at the commit, when it
    // is on the first-parent line, or where the line joins its ancestry,
    // when it came in through a merge's other parent.
    let mut args = vec![
        "rev-list".to_owned(),
        "--first-parent".to_owned(),
        "--parents".to_owned(),
        head,
    ];
    args.extend(
        commit::parents(git, dir, sha)?
            .into_iter()
            .map(|parent| format!("^{parent}")),
    );
    args.push("--".to_owned());
    let stdout = git.run(dir, &args, Reach::Local)?;
    line_down_to(&stdout, sha)
}

/// The first-parent line `rev-list --parents` printed, from its first
/// commit down to `sha`, refused when `sha` is not on it or when a commit
/// down to it, `sha` included, is a merge.
fn line_down_to(stdout: &str, sha: &str) -> Result<Vec<String>, GitError> {
    let mut line = Vec::new();
    let mut merge = None;
    for entry in stdout.lines() {
        let mut ids = entry.split_whitespace();
        let Some(id) = ids.next() else {
            continue;
        };
        if ids.count() > 1 && merge.is_none() {
            merge = Some(id);
        }
        line.push(id.to_owned());
        if id != sha {
            continue;
        }
        // Only once the commit is known to be on the line: one that came in
        // through a merge is off the branch, whatever lies between.
        return match merge {
            Some(merge) => Err(GitError::new(
                GitErrorKind::MergeInRange,
                format!("the merge commit {merge} is between {sha} and HEAD"),
            )),
            None => Ok(line),
        };
    }
    Err(not_on_branch(sha))
}

fn not_on_branch(sha: &str) -> GitError {
    GitError::new(
        GitErrorKind::NotOnBranch,
        format!("{sha} is not on the first-parent line of the branch checked out"),
    )
}

/// The message as `git commit --cleanup=whitespace` would keep it, through
/// `git stripspace` on stdin: trailing spaces and extra blank lines go,
/// lines starting with `#` stay.
fn cleaned_message(git: &Git, dir: &Path, message: &CommitMessage) -> Result<String, GitError> {
    let summary = message.summary.trim();
    if summary.is_empty() {
        return Err(GitError::new(
            GitErrorKind::Failed,
            "a commit needs a summary",
        ));
    }
    let mut text = summary.to_owned();
    if let Some(description) = message.description.as_deref() {
        text.push_str("\n\n");
        text.push_str(description);
    }
    text.push('\n');
    git.run_with_input(dir, ["stripspace"], text.as_bytes())
}

/// Who commits here now, with the time: `Name <email> 1700000000 +0400`,
/// from the user's configuration and environment, as `git commit` reads
/// them.
pub(super) fn committer_ident(git: &Git, dir: &Path) -> Result<String, GitError> {
    let output = git.output(dir, ["var", "GIT_COMMITTER_IDENT"], Reach::Local)?;
    if output.success {
        return Ok(output.stdout.trim().to_owned());
    }
    let kind = if committing::says_identity_unknown(&output.stderr) {
        GitErrorKind::IdentityUnknown
    } else {
        classify_stderr(&output.stderr)
    };
    Err(GitError::new(kind, "git does not know who commits").with_details(output.stderr))
}

/// The raw commit object `raw` with `parent` as its only parent when one is
/// given (its own kept otherwise), `committer` as its committer, its
/// signature dropped, and `message` as its message when one is given, in
/// UTF-8, which drops its `encoding` header. Everything else keeps its
/// exact bytes: the author with its date, other headers, an untouched
/// message in its own encoding.
fn rewritten(
    raw: &[u8],
    parent: Option<&str>,
    committer: &str,
    message: Option<&[u8]>,
) -> Result<Vec<u8>, GitError> {
    let malformed = || GitError::new(GitErrorKind::Failed, "git printed a malformed commit");
    let split = raw
        .windows(2)
        .position(|pair| pair == b"\n\n")
        .ok_or_else(malformed)?;
    let (header, body) = (&raw[..split], &raw[split + 2..]);
    let mut lines: Vec<&[u8]> = Vec::new();
    let committer_line = [b"committer ".as_slice(), committer.as_bytes()].concat();
    let parent_line = parent.map(|sha| [b"parent ".as_slice(), sha.as_bytes()].concat());
    // A header's continuation lines start with a space: they go with it.
    let mut dropping = false;
    for line in header.split(|byte| *byte == b'\n') {
        if line.starts_with(b" ") {
            if !dropping {
                lines.push(line);
            }
            continue;
        }
        dropping = SIGNATURE_HEADERS
            .iter()
            .any(|signature| line.starts_with(signature))
            || (line.starts_with(b"parent ") && parent_line.is_some())
            || (line.starts_with(b"encoding ") && message.is_some());
        if dropping {
            continue;
        }
        if line.starts_with(b"committer ") {
            lines.push(&committer_line);
        } else {
            lines.push(line);
        }
        if line.starts_with(b"tree ")
            && let Some(parent_line) = &parent_line
        {
            lines.push(parent_line);
        }
    }
    if !lines.first().is_some_and(|line| line.starts_with(b"tree ")) {
        return Err(malformed());
    }
    let mut object = lines.join(b"\n".as_slice());
    object.extend_from_slice(b"\n\n");
    object.extend_from_slice(message.unwrap_or(body));
    Ok(object)
}

/// Moves `branch` from `expected` to `tip` in one step that git refuses
/// when the branch no longer points at `expected`: a commit or a reset made
/// meanwhile is never lost.
fn move_branch(
    git: &Git,
    dir: &Path,
    branch: &str,
    tip: &str,
    expected: &str,
) -> Result<(), GitError> {
    let reference = format!("{LOCAL_BRANCH_PREFIX}{branch}");
    let output = git.output(
        dir,
        ["update-ref", "-m", REWORD_REFLOG, &reference, tip, expected],
        Reach::Local,
    )?;
    if output.success {
        return Ok(());
    }
    let kind = if commit::verify(git, dir, &reference)?.as_deref() == Some(expected) {
        classify_stderr(&output.stderr)
    } else {
        GitErrorKind::HeadMoved
    };
    Err(
        GitError::new(kind, format!("git update-ref {reference} failed"))
            .with_details(output.stderr),
    )
}

#[cfg(test)]
mod tests {
    use std::fs;
    use std::path::{Path, PathBuf};

    use super::super::testing::{
        commit_file, git_at, git_in, git_stops, origin_with_clone, repository, rev_parse,
    };
    use super::*;

    fn git() -> Git {
        Git::locate().unwrap()
    }

    fn message(summary: &str, description: Option<&str>) -> CommitMessage {
        CommitMessage {
            summary: summary.to_owned(),
            description: description.map(str::to_owned),
        }
    }

    fn raw(repo: &Path, revision: &str) -> String {
        git_in(repo, &["cat-file", "commit", revision])
    }

    fn format(repo: &Path, revision: &str, placeholder: &str) -> String {
        git_in(
            repo,
            &["log", "-1", &format!("--format={placeholder}"), revision],
        )
    }

    /// `main` with `base`, then `one`, `two` (by another author) and
    /// `three`, each changing its own file; answers `two`'s sha.
    fn four_commits(dir: &Path) -> (PathBuf, String) {
        let repo = repository(dir);
        commit_file(&repo, "one.txt", "one\n", "one");
        fs::write(repo.join("two.txt"), "two\n").unwrap();
        git_in(&repo, &["add", "--", "two.txt"]);
        git_at(
            &repo,
            1_600_000_000,
            &[
                "commit",
                "-q",
                "--author=Another Author <another@gitzourite.invalid>",
                "-m",
                "two",
            ],
        );
        let two = rev_parse(&repo, "HEAD");
        commit_file(&repo, "three.txt", "three\n", "three");
        (repo, two)
    }

    #[test]
    fn rewords_head_and_leaves_what_is_staged_and_changed() {
        let dir = tempfile::tempdir().unwrap();
        let repo = repository(dir.path());
        commit_file(&repo, "f.txt", "one\n", "one");
        let before = rev_parse(&repo, "HEAD");
        fs::write(repo.join("f.txt"), "staged\n").unwrap();
        git_in(&repo, &["add", "--", "f.txt"]);
        fs::write(repo.join("f.txt"), "unstaged\n").unwrap();
        let status = git_in(&repo, &["status", "--porcelain"]);
        let staged = git_in(&repo, &["diff", "--cached"]);

        let tip = reword(
            &git(),
            &repo,
            "main",
            &before[..7],
            &message("better  ", Some("\nwhy it matters   \n\n\n# kept\n")),
        )
        .unwrap();

        assert_eq!(tip, rev_parse(&repo, "main"));
        assert_ne!(tip, before);
        assert_eq!(
            format(&repo, "HEAD", "%B"),
            "better\n\nwhy it matters\n\n# kept\n\n"
        );
        assert_eq!(
            rev_parse(&repo, "HEAD^{tree}"),
            rev_parse(&repo, &format!("{before}^{{tree}}"))
        );
        assert_eq!(
            rev_parse(&repo, "HEAD~1"),
            rev_parse(&repo, &format!("{before}~1"))
        );
        assert_eq!(
            format(&repo, "HEAD", "%an %ae %ad"),
            format(&repo, &before, "%an %ae %ad")
        );
        assert_eq!(git_in(&repo, &["status", "--porcelain"]), status);
        assert_eq!(git_in(&repo, &["diff", "--cached"]), staged);
        assert_eq!(
            fs::read_to_string(repo.join("f.txt")).unwrap(),
            "unstaged\n"
        );
        assert!(git_in(&repo, &["reflog", "-1", "main"]).contains(REWORD_REFLOG));
    }

    #[test]
    fn rewords_a_commit_below_head_and_rewrites_its_descendants_as_they_were() {
        let dir = tempfile::tempdir().unwrap();
        let (repo, two) = four_commits(dir.path());
        let three = rev_parse(&repo, "HEAD");

        let tip = reword(&git(), &repo, "main", &two, &message("two, better", None)).unwrap();

        let new_two = rev_parse(&repo, "HEAD~1");
        assert_eq!(tip, rev_parse(&repo, "HEAD"));
        assert_eq!(format(&repo, "HEAD~1", "%B"), "two, better\n\n");
        assert_eq!(format(&repo, "HEAD", "%B"), format(&repo, &three, "%B"));
        assert_eq!(
            rev_parse(&repo, "HEAD~2"),
            rev_parse(&repo, &format!("{two}~1"))
        );
        for (new, old) in [
            (tip.as_str(), three.as_str()),
            (new_two.as_str(), two.as_str()),
        ] {
            assert_eq!(
                rev_parse(&repo, &format!("{new}^{{tree}}")),
                rev_parse(&repo, &format!("{old}^{{tree}}"))
            );
            let author = |sha: &str| {
                raw(&repo, sha)
                    .lines()
                    .find(|line| line.starts_with("author "))
                    .map(str::to_owned)
            };
            assert_eq!(author(new), author(old));
            assert_eq!(
                format(&repo, new, "%cn %ce"),
                "Committer committer@gitzourite.invalid\n"
            );
        }
        assert_eq!(format(&repo, "HEAD~1", "%an"), "Another Author\n");
    }

    #[test]
    fn keeps_the_encoding_and_bytes_of_the_messages_it_does_not_edit() {
        let dir = tempfile::tempdir().unwrap();
        let repo = repository(dir.path());
        commit_file(&repo, "a.txt", "a\n", "a");
        let a = rev_parse(&repo, "HEAD");
        fs::write(repo.join("b.txt"), "b\n").unwrap();
        git_in(&repo, &["add", "--", "b.txt"]);
        let latin1 = dir.path().join("latin1.txt");
        fs::write(&latin1, b"caf\xe9\n").unwrap();
        git_in(
            &repo,
            &[
                "-c",
                "i18n.commitEncoding=ISO-8859-1",
                "commit",
                "-q",
                "-F",
                latin1.to_str().unwrap(),
            ],
        );
        let before = git()
            .run_bytes(&repo, ["cat-file", "commit", "HEAD"], Reach::Local)
            .unwrap();

        reword(&git(), &repo, "main", &a, &message("a, better", None)).unwrap();

        let after = git()
            .run_bytes(&repo, ["cat-file", "commit", "HEAD"], Reach::Local)
            .unwrap();
        assert!(after.ends_with(b"\n\ncaf\xe9\n"));
        assert!(
            after
                .windows(20)
                .any(|bytes| bytes == b"encoding ISO-8859-1\n")
        );
        assert!(before.ends_with(b"\n\ncaf\xe9\n"));
    }

    #[test]
    fn refuses_a_commit_with_a_merge_between_it_and_head() {
        let dir = tempfile::tempdir().unwrap();
        let repo = repository(dir.path());
        commit_file(&repo, "before.txt", "before\n", "before");
        let before = rev_parse(&repo, "HEAD");
        git_in(&repo, &["switch", "-q", "-c", "feature"]);
        commit_file(&repo, "feature.txt", "feature\n", "feature");
        let feature = rev_parse(&repo, "HEAD");
        git_in(&repo, &["switch", "-q", "main"]);
        git_in(&repo, &["merge", "-q", "--no-ff", "--no-edit", "feature"]);
        let merge = rev_parse(&repo, "HEAD");
        commit_file(&repo, "after.txt", "after\n", "after");
        let after = rev_parse(&repo, "HEAD");

        let behind_merge = rewrite_target(&git(), &repo, &before).unwrap_err();
        let the_merge = reword(&git(), &repo, "main", &merge, &message("m", None)).unwrap_err();
        let merged_in = rewrite_target(&git(), &repo, &feature).unwrap_err();
        let above_merge = reword(&git(), &repo, "main", &after, &message("after!", None));

        assert_eq!(behind_merge.kind, GitErrorKind::MergeInRange);
        assert_eq!(the_merge.kind, GitErrorKind::MergeInRange);
        assert_eq!(merged_in.kind, GitErrorKind::NotOnBranch);
        assert!(above_merge.is_ok());
        assert_eq!(rev_parse(&repo, "HEAD~1"), merge);
    }

    #[test]
    fn refuses_a_detached_head_a_commit_off_the_branch_and_a_busy_tree() {
        let dir = tempfile::tempdir().unwrap();
        let repo = repository(dir.path());
        let base = rev_parse(&repo, "HEAD");
        git_in(&repo, &["switch", "-q", "-c", "side"]);
        commit_file(&repo, "shared.txt", "side\n", "side");
        let side = rev_parse(&repo, "HEAD");
        git_in(&repo, &["switch", "-q", "main"]);
        commit_file(&repo, "shared.txt", "main\n", "main");

        let off_branch = rewrite_target(&git(), &repo, &side).unwrap_err();
        let unknown = rewrite_target(&git(), &repo, "abcdef12").unwrap_err();
        let moved = reword(&git(), &repo, "side", &base, &message("x", None)).unwrap_err();
        git_stops(&repo, &["merge", "side"]);
        let busy = rewrite_target(&git(), &repo, &base).unwrap_err();
        git_in(&repo, &["merge", "--abort"]);
        git_in(&repo, &["switch", "-q", "--detach", "HEAD"]);
        let detached = rewrite_target(&git(), &repo, &base).unwrap_err();

        assert_eq!(off_branch.kind, GitErrorKind::NotOnBranch);
        assert_eq!(unknown.kind, GitErrorKind::NotFound);
        assert_eq!(moved.kind, GitErrorKind::HeadMoved);
        assert_eq!(busy.kind, GitErrorKind::OperationInProgress);
        assert_eq!(detached.kind, GitErrorKind::DetachedHead);
    }

    #[test]
    fn refuses_to_move_a_branch_that_moved_meanwhile() {
        let dir = tempfile::tempdir().unwrap();
        let (repo, two) = four_commits(dir.path());
        let stale = rev_parse(&repo, "HEAD~1");
        let current = rev_parse(&repo, "HEAD");

        let raced = move_branch(&git(), &repo, "main", &two, &stale).unwrap_err();

        assert_eq!(raced.kind, GitErrorKind::HeadMoved);
        assert_eq!(rev_parse(&repo, "main"), current);
    }

    #[test]
    fn reads_the_message_and_whether_a_remote_branch_holds_the_commit() {
        let dir = tempfile::tempdir().unwrap();
        let (_origin, clone) = origin_with_clone(dir.path());
        let pushed = rev_parse(&clone, "HEAD");
        fs::write(clone.join("local.txt"), "local\n").unwrap();
        git_in(&clone, &["add", "--", "local.txt"]);
        git_in(
            &clone,
            &["commit", "-q", "-m", "local", "-m", "with a body"],
        );
        let local = rev_parse(&clone, "HEAD");

        let held = rewrite_target(&git(), &clone, &pushed).unwrap();
        let own = rewrite_target(&git(), &clone, &local).unwrap();

        assert_eq!(
            held,
            RewriteTarget {
                message: "first".to_owned(),
                pushed: true
            }
        );
        assert_eq!(
            own,
            RewriteTarget {
                message: "local\n\nwith a body".to_owned(),
                pushed: false
            }
        );
    }

    #[test]
    fn rewrites_the_parent_and_committer_and_drops_the_signature() {
        let raw = b"tree 1111\nparent 2222\nauthor A <a@x> 1 +0000\ncommitter C <c@x> 1 +0000\nencoding ISO-8859-1\ngpgsig -----BEGIN PGP SIGNATURE-----\n \n abc\n -----END PGP SIGNATURE-----\nextra kept\n continued\n\ncaf\xe9\n";

        let moved = rewritten(raw, Some("3333"), "Me <me@x> 9 +0400", None).unwrap();
        let reworded = rewritten(raw, None, "Me <me@x> 9 +0400", Some(b"new\n")).unwrap();

        assert_eq!(
            moved,
            b"tree 1111\nparent 3333\nauthor A <a@x> 1 +0000\ncommitter Me <me@x> 9 +0400\nencoding ISO-8859-1\nextra kept\n continued\n\ncaf\xe9\n"
        );
        assert_eq!(
            reworded,
            b"tree 1111\nparent 2222\nauthor A <a@x> 1 +0000\ncommitter Me <me@x> 9 +0400\nextra kept\n continued\n\nnew\n"
        );
    }

    #[test]
    fn gives_a_root_commit_no_parent_and_refuses_a_malformed_object() {
        let root = b"tree 1111\nauthor A <a@x> 1 +0000\ncommitter C <c@x> 1 +0000\n\nroot\n";

        let reworded = rewritten(root, None, "Me <me@x> 9 +0000", Some(b"first\n")).unwrap();
        let malformed = rewritten(b"no blank line", None, "Me", None).unwrap_err();

        assert_eq!(
            reworded,
            b"tree 1111\nauthor A <a@x> 1 +0000\ncommitter Me <me@x> 9 +0000\n\nfirst\n"
        );
        assert_eq!(malformed.kind, GitErrorKind::Failed);
    }

    #[test]
    fn rewords_the_root_commit() {
        let dir = tempfile::tempdir().unwrap();
        let repo = repository(dir.path());
        let base = rev_parse(&repo, "HEAD");
        commit_file(&repo, "a.txt", "a\n", "a");

        reword(
            &git(),
            &repo,
            "main",
            &base,
            &message("the very first", None),
        )
        .unwrap();

        assert_eq!(format(&repo, "HEAD~1", "%B"), "the very first\n\n");
        assert_eq!(git_in(&repo, &["rev-list", "--count", "HEAD"]), "2\n");
    }

    #[test]
    fn reads_the_first_parent_line_down_to_a_commit() {
        let stdout = "c b\nb a\na\n";

        assert_eq!(line_down_to(stdout, "b").unwrap(), ["c", "b"]);
        assert_eq!(
            line_down_to("c b x\nb a\n", "b").unwrap_err().kind,
            GitErrorKind::MergeInRange
        );
        assert_eq!(
            line_down_to(stdout, "z").unwrap_err().kind,
            GitErrorKind::NotOnBranch
        );
        assert_eq!(
            line_down_to("c b x\nb a\n", "z").unwrap_err().kind,
            GitErrorKind::NotOnBranch
        );
    }
}

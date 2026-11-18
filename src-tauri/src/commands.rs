//! The commands the front end invokes. Each one is thin: it runs a `git/`
//! function off the main thread and returns its result.

use std::path::PathBuf;

use crate::git::commit::{self, CommitDetail};
use crate::git::diff::{self, DiffTarget, FileDiff};
use crate::git::error::{GitError, GitErrorKind};
use crate::git::history::{self, HistoryFilter, HistoryPage};
use crate::git::refs::{self, RepositoryRefs};
use crate::git::repository::{self, Repository};
use crate::git::runner::Git;

/// The repository that holds `path`.
#[tauri::command]
pub async fn inspect_repository(path: String) -> Result<Repository, GitError> {
    off_main_thread(move || repository::inspect(&Git::locate()?, &PathBuf::from(path))).await
}

/// Clones `url` into `destination`, an absolute path that does not exist yet
/// or is an empty folder.
#[tauri::command]
pub async fn clone_repository(url: String, destination: String) -> Result<Repository, GitError> {
    off_main_thread(move || repository::clone(&Git::locate()?, &url, &PathBuf::from(destination)))
        .await
}

/// The page of the history of the repository at `path` that starts `skip`
/// commits in.
#[tauri::command]
pub async fn history_page(
    path: String,
    filter: HistoryFilter,
    skip: usize,
) -> Result<HistoryPage, GitError> {
    off_main_thread(move || history::page(&Git::locate()?, &PathBuf::from(path), &filter, skip))
        .await
}

/// HEAD, the branches and the tags of the repository at `path`.
#[tauri::command]
pub async fn history_refs(path: String) -> Result<RepositoryRefs, GitError> {
    off_main_thread(move || refs::read(&Git::locate()?, &PathBuf::from(path))).await
}

/// The commit `sha` (a full id or a unique prefix) with its message and
/// changed files.
#[tauri::command]
pub async fn commit_detail(path: String, sha: String) -> Result<CommitDetail, GitError> {
    off_main_thread(move || commit::detail(&Git::locate()?, &PathBuf::from(path), &sha)).await
}

/// The diff of one file of the commit `sha`.
#[tauri::command]
pub async fn file_diff(path: String, sha: String, file: DiffTarget) -> Result<FileDiff, GitError> {
    off_main_thread(move || diff::read(&Git::locate()?, &PathBuf::from(path), &sha, &file)).await
}

/// Git may run for minutes (a clone over a slow network): on a blocking
/// thread, the window stays responsive meanwhile.
async fn off_main_thread<T, F>(work: F) -> Result<T, GitError>
where
    F: FnOnce() -> Result<T, GitError> + Send + 'static,
    T: Send + 'static,
{
    tauri::async_runtime::spawn_blocking(work)
        .await
        .map_err(|error| {
            GitError::new(GitErrorKind::Failed, format!("git task stopped: {error}"))
        })?
}

//! The commands the front end invokes. Each one is thin: it runs a `git/`
//! function off the main thread and returns its result.

use std::path::PathBuf;

use crate::git::error::{GitError, GitErrorKind};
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

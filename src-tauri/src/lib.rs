mod commands;
mod git;
mod watcher;

/// Starts the GitZourite window. Commands and plugins are registered here as
/// the modules that need them land.
pub fn run() -> tauri::Result<()> {
    tauri::Builder::default()
        // The folder pickers of "Open a repository" and "Clone".
        .plugin(tauri_plugin_dialog::init())
        // Open tabs and recent repositories.
        .plugin(tauri_plugin_store::Builder::default().build())
        // The repositories watched for changes made outside the app.
        .manage(watcher::Watchers::default())
        .invoke_handler(tauri::generate_handler![
            commands::inspect_repository,
            commands::clone_repository,
            commands::history_page,
            commands::history_refs,
            commands::commit_detail,
            commands::file_diff,
            commands::list_branches,
            commands::checkout_branch,
            commands::create_branch,
            commands::delete_branch,
            commands::fetch_all,
            commands::push_branch,
            commands::force_push_branch,
            commands::working_copy_status,
            commands::stage_file,
            commands::unstage_file,
            commands::stage_all,
            commands::unstage_all,
            commands::working_file_diff,
            commands::commit_changes,
            commands::last_commit,
            commands::merge_preview,
            commands::merge_branch,
            commands::pull_current,
            commands::pull_branch,
            commands::watch_repository,
            commands::unwatch_repository,
        ])
        .run(tauri::generate_context!())
}

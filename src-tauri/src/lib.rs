mod commands;
mod git;

/// Starts the GitZourite window. Commands and plugins are registered here as
/// the modules that need them land.
pub fn run() -> tauri::Result<()> {
    tauri::Builder::default()
        // The folder pickers of "Open a repository" and "Clone".
        .plugin(tauri_plugin_dialog::init())
        // Open tabs and recent repositories.
        .plugin(tauri_plugin_store::Builder::default().build())
        .invoke_handler(tauri::generate_handler![
            commands::inspect_repository,
            commands::clone_repository,
            commands::history_page,
            commands::history_refs,
            commands::commit_detail,
            commands::file_diff,
        ])
        .run(tauri::generate_context!())
}

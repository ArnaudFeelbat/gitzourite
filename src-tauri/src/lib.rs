/// Starts the GitZourite window. Commands and plugins are registered here as
/// the modules that need them land.
pub fn run() -> tauri::Result<()> {
    tauri::Builder::default().run(tauri::generate_context!())
}

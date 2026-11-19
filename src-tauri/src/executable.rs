//! Finds the command-line tools the app runs (`git`, `gh`) the way a shell
//! would, and where Homebrew puts them when `PATH` does not say.

use std::env;
use std::ffi::OsStr;
use std::path::PathBuf;

/// Where command-line tools usually live on macOS when they are not on
/// `PATH`: an app opened from the Finder inherits launchd's minimal `PATH`,
/// which misses Homebrew.
const HOMEBREW_LOCATIONS: &[&str] = &["/opt/homebrew/bin", "/usr/local/bin"];

/// The first file called `name` in the `PATH` entries, then in the
/// fallbacks.
pub fn find(name: &str, path: Option<&OsStr>, fallbacks: &[&str]) -> Option<PathBuf> {
    let on_path = path.into_iter().flat_map(env::split_paths);
    let fallbacks = fallbacks.iter().map(PathBuf::from);
    on_path
        .chain(fallbacks)
        .map(|dir| dir.join(name))
        .find(|candidate| candidate.is_file())
}

/// `find` on the process's own `PATH`, then in Homebrew's folders.
pub fn locate(name: &str, extra_fallbacks: &[&str]) -> Option<PathBuf> {
    let fallbacks: Vec<&str> = HOMEBREW_LOCATIONS
        .iter()
        .chain(extra_fallbacks)
        .copied()
        .collect();
    find(name, env::var_os("PATH").as_deref(), &fallbacks)
}

#[cfg(test)]
mod tests {
    use std::fs;
    use std::path::Path;

    use super::*;

    fn fake_tool_in(dir: &Path) -> PathBuf {
        let tool = dir.join("tool");
        fs::write(&tool, "").unwrap();
        tool
    }

    #[test]
    fn finds_the_tool_on_path_first() {
        let on_path = tempfile::tempdir().unwrap();
        let fallback = tempfile::tempdir().unwrap();
        let expected = fake_tool_in(on_path.path());
        fake_tool_in(fallback.path());
        let path = env::join_paths([on_path.path()]).unwrap();

        let found = find("tool", Some(&path), &[fallback.path().to_str().unwrap()]);

        assert_eq!(found, Some(expected));
    }

    #[test]
    fn falls_back_to_the_usual_locations_when_path_lacks_the_tool() {
        let empty = tempfile::tempdir().unwrap();
        let fallback = tempfile::tempdir().unwrap();
        let expected = fake_tool_in(fallback.path());
        let path = env::join_paths([empty.path()]).unwrap();

        let found = find("tool", Some(&path), &[fallback.path().to_str().unwrap()]);

        assert_eq!(found, Some(expected));
    }

    #[test]
    fn finds_nothing_when_the_tool_is_nowhere() {
        let empty = tempfile::tempdir().unwrap();

        assert_eq!(find("tool", None, &[empty.path().to_str().unwrap()]), None);
    }

    #[test]
    fn ignores_a_folder_named_like_the_tool() {
        let dir = tempfile::tempdir().unwrap();
        fs::create_dir(dir.path().join("tool")).unwrap();

        assert_eq!(find("tool", None, &[dir.path().to_str().unwrap()]), None);
    }
}

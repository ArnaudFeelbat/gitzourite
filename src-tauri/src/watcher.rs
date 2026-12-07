//! Watches the open repositories' work trees and git folders, and says when
//! one changed behind the app's back: an editor saved a file, a terminal
//! committed, a fetch ran.

use std::collections::{BTreeSet, HashMap};
use std::ffi::OsString;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::mpsc::{self, Receiver, RecvTimeoutError};
use std::sync::{Mutex, PoisonError};
use std::thread;
use std::time::{Duration, Instant};

use notify::{EventKind, RecommendedWatcher, RecursiveMode, Watcher};

use crate::git::error::{GitError, GitErrorKind};
use crate::git::runner::{Git, Reach};

/// How long a repository must stay quiet before its change is reported: a
/// checkout or a save writes many files in a burst, which is one change.
const QUIET: Duration = Duration::from_millis(300);
/// The longest a change waits to be reported while writes keep coming, as
/// during a long build: the app catches up every so often meanwhile.
const MAX_WAIT: Duration = Duration::from_secs(2);
/// Past this many changed files in one burst, checking which ones git
/// ignores costs more than reading the repository again.
const MAX_IGNORE_CHECK: usize = 1000;

/// Inside the git folder, what changes without changing anything the app
/// shows: objects are only reachable through refs, which change too; the
/// reflogs follow their refs; lock files come and go around every write.
const GIT_NOISE_FOLDERS: &[&str] = &["objects", "logs"];
/// The one reflog that is not noise: it is the stash. Dropping any stash
/// but the newest rewrites it and leaves `refs/stash` as it was.
const STASH_REFLOG: &str = "logs/refs/stash";
const LOCK_SUFFIX: &str = ".lock";

/// One watcher per repository the front end shows, by the path it gave.
/// Dropping a watcher stops its events, which ends its debouncing thread.
#[derive(Default)]
pub struct Watchers {
    watching: Mutex<HashMap<String, RecommendedWatcher>>,
}

impl Watchers {
    /// Watches the repository at `path`, calling `changed` once per burst
    /// of changes that matter. Watching it again changes nothing.
    pub fn watch(
        &self,
        git: &Git,
        path: &str,
        changed: impl Fn() + Send + 'static,
    ) -> Result<(), GitError> {
        let mut watching = self.watching.lock().unwrap_or_else(PoisonError::into_inner);
        if watching.contains_key(path) {
            return Ok(());
        }
        let places = Places::of(git, Path::new(path))?;
        let (sender, receiver) = mpsc::channel();
        let mut watcher = notify::recommended_watcher(sender).map_err(watch_failure)?;
        watcher
            .watch(&places.work_tree, RecursiveMode::Recursive)
            .map_err(watch_failure)?;
        if !places.git_dir.starts_with(&places.work_tree) {
            watcher
                .watch(&places.git_dir, RecursiveMode::Recursive)
                .map_err(watch_failure)?;
        }
        let git = git.clone();
        thread::spawn(move || debounce(&receiver, &git, &places, &changed));
        watching.insert(path.to_owned(), watcher);
        Ok(())
    }

    /// Stops watching the repository at `path`, if it was watched.
    pub fn unwatch(&self, path: &str) {
        self.watching
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .remove(path);
    }
}

fn watch_failure(error: notify::Error) -> GitError {
    GitError::new(
        GitErrorKind::Failed,
        format!("the repository could not be watched: {error}"),
    )
}

/// Where a repository's files are, as the file system reports them: event
/// paths are canonical (`/private/var/…` for `/var/…`).
struct Places {
    work_tree: PathBuf,
    git_dir: PathBuf,
}

impl Places {
    fn of(git: &Git, path: &Path) -> Result<Self, GitError> {
        let git_dir = git.run(path, ["rev-parse", "--absolute-git-dir"], Reach::Local)?;
        Ok(Self {
            work_tree: canonical(path)?,
            git_dir: canonical(Path::new(git_dir.trim_end_matches('\n')))?,
        })
    }
}

fn canonical(path: &Path) -> Result<PathBuf, GitError> {
    fs::canonicalize(path).map_err(|error| {
        GitError::new(
            GitErrorKind::NotARepository,
            format!("{} cannot be read: {error}", path.display()),
        )
    })
}

/// What one burst of events changed.
#[derive(Debug, Default, PartialEq, Eq)]
struct Burst {
    /// Something in the git folder that matters: the index, HEAD, a ref.
    git_changed: bool,
    /// The file system dropped events: anything may have changed.
    overflowed: bool,
    /// The work tree's files that changed, relative to its root.
    files: BTreeSet<PathBuf>,
}

impl Burst {
    fn add(&mut self, event: notify::Result<notify::Event>, places: &Places) {
        let event = match event {
            Ok(event) => event,
            // A watcher error loses events: the safe reading is a change.
            Err(_) => {
                self.overflowed = true;
                return;
            }
        };
        if event.need_rescan() {
            self.overflowed = true;
        }
        if matches!(event.kind, EventKind::Access(_)) {
            return;
        }
        for path in &event.paths {
            match classify(path, places) {
                Place::Git => self.git_changed = true,
                Place::WorkTree(file) => {
                    self.files.insert(file);
                }
                Place::Noise => {}
            }
        }
    }

    fn is_empty(&self) -> bool {
        !self.git_changed && !self.overflowed && self.files.is_empty()
    }

    /// Whether the burst changed what the app shows. Files git ignores (a
    /// build's output, `node_modules`) change nothing it shows.
    fn matters(&self, git: &Git, work_tree: &Path) -> bool {
        if self.git_changed || self.overflowed {
            return true;
        }
        if self.files.is_empty() {
            return false;
        }
        if self.files.len() > MAX_IGNORE_CHECK {
            return true;
        }
        // On any failure, reading the repository again is the safe side.
        count_ignored(git, work_tree, &self.files)
            .map(|ignored| ignored < self.files.len())
            .unwrap_or(true)
    }
}

/// Where an event's path is.
#[derive(Debug, PartialEq, Eq)]
enum Place {
    Git,
    WorkTree(PathBuf),
    Noise,
}

fn classify(path: &Path, places: &Places) -> Place {
    if let Ok(inside) = path.strip_prefix(&places.git_dir) {
        return if is_git_noise(inside) {
            Place::Noise
        } else {
            Place::Git
        };
    }
    match path.strip_prefix(&places.work_tree) {
        // The root itself changing (its own metadata) changes no file.
        Ok(file) if file.as_os_str().is_empty() => Place::Noise,
        Ok(file) => Place::WorkTree(file.to_owned()),
        Err(_) => Place::Noise,
    }
}

/// Whether a path inside the git folder changes nothing the app shows.
fn is_git_noise(inside: &Path) -> bool {
    if inside == Path::new(STASH_REFLOG) {
        return false;
    }
    let in_noise_folder = inside.components().next().is_some_and(|first| {
        GIT_NOISE_FOLDERS
            .iter()
            .any(|folder| first.as_os_str() == *folder)
    });
    let is_lock = inside
        .file_name()
        .is_some_and(|name| name.to_string_lossy().ends_with(LOCK_SUFFIX));
    in_noise_folder || is_lock || inside.as_os_str().is_empty()
}

/// How many of `files` git ignores. Tracked files are never ignored,
/// whatever the patterns say. Without `--stdin`, git may quote an unusual
/// path, but always prints one line per ignored path: counting the lines
/// is exact.
fn count_ignored(
    git: &Git,
    work_tree: &Path,
    files: &BTreeSet<PathBuf>,
) -> Result<usize, GitError> {
    let mut args: Vec<OsString> = vec!["check-ignore".into(), "--".into()];
    // `./` keeps a file named like magic (`:(top)x`) a file name.
    args.extend(
        files
            .iter()
            .map(|file| Path::new(".").join(file).into_os_string()),
    );
    let output = git.output_with_magic(work_tree, &args, Reach::Local)?;
    // Exit 1 with nothing on stderr: none of them is ignored.
    if !output.success && !output.stderr.trim().is_empty() {
        return Err(
            GitError::new(GitErrorKind::Failed, "git check-ignore failed")
                .with_details(output.stderr),
        );
    }
    Ok(output.stdout.lines().count())
}

/// Gathers events into bursts and reports each burst that matters, until
/// the watcher is dropped.
fn debounce(
    receiver: &Receiver<notify::Result<notify::Event>>,
    git: &Git,
    places: &Places,
    changed: &impl Fn(),
) {
    while let Ok(first) = receiver.recv() {
        let mut burst = Burst::default();
        burst.add(first, places);
        let started = Instant::now();
        loop {
            let waited = started.elapsed();
            if waited >= MAX_WAIT {
                break;
            }
            match receiver.recv_timeout(QUIET.min(MAX_WAIT - waited)) {
                Ok(event) => burst.add(event, places),
                Err(RecvTimeoutError::Timeout) => break,
                Err(RecvTimeoutError::Disconnected) => return,
            }
        }
        if !burst.is_empty() && burst.matters(git, &places.work_tree) {
            changed();
        }
    }
}

#[cfg(test)]
mod tests {
    use std::sync::Arc;
    use std::sync::atomic::{AtomicUsize, Ordering};

    use super::*;
    use crate::git::testing::{commit_file, git_in};

    /// Long enough for the file system to report a write on a busy machine.
    const PATIENCE: Duration = Duration::from_secs(15);

    fn places() -> Places {
        Places {
            work_tree: PathBuf::from("/repo"),
            git_dir: PathBuf::from("/repo/.git"),
        }
    }

    #[test]
    fn tells_the_git_folder_from_the_work_tree() {
        let places = places();
        let at = |path: &str| classify(Path::new(path), &places);

        assert_eq!(at("/repo/.git/index"), Place::Git);
        assert_eq!(at("/repo/.git/refs/heads/main"), Place::Git);
        assert_eq!(at("/repo/.git/HEAD"), Place::Git);
        assert_eq!(at("/repo/.git/MERGE_HEAD"), Place::Git);
        assert_eq!(at("/repo/.git/refs/stash"), Place::Git);
        assert_eq!(at("/repo/.git/logs/refs/stash"), Place::Git);
        assert_eq!(at("/repo/src/a b.rs"), Place::WorkTree("src/a b.rs".into()));
        assert_eq!(at("/repo/Cargo.lock"), Place::WorkTree("Cargo.lock".into()));
    }

    #[test]
    fn ignores_objects_reflogs_locks_and_elsewhere() {
        let places = places();
        let at = |path: &str| classify(Path::new(path), &places);

        assert_eq!(at("/repo/.git/objects/ab/cdef"), Place::Noise);
        assert_eq!(at("/repo/.git/logs/HEAD"), Place::Noise);
        assert_eq!(at("/repo/.git/index.lock"), Place::Noise);
        assert_eq!(at("/repo/.git/refs/heads/main.lock"), Place::Noise);
        assert_eq!(at("/repo/.git"), Place::Noise);
        assert_eq!(at("/repo"), Place::Noise);
        assert_eq!(at("/elsewhere/file"), Place::Noise);
    }

    #[test]
    fn reads_a_git_folder_outside_the_work_tree() {
        let places = Places {
            work_tree: PathBuf::from("/worktrees/feature"),
            git_dir: PathBuf::from("/repo/.git/worktrees/feature"),
        };

        assert_eq!(
            classify(Path::new("/repo/.git/worktrees/feature/HEAD"), &places),
            Place::Git
        );
    }

    fn burst_of(files: &[&str]) -> Burst {
        Burst {
            files: files.iter().map(PathBuf::from).collect(),
            ..Burst::default()
        }
    }

    #[test]
    fn a_burst_of_ignored_files_does_not_matter() {
        let dir = tempfile::tempdir().unwrap();
        git_in(dir.path(), &["init", "-q"]);
        commit_file(dir.path(), ".gitignore", "target/\n*.log\n", "ignore");
        fs::write(dir.path().join("kept.log"), "tracked anyway\n").unwrap();
        git_in(dir.path(), &["add", "-f", "kept.log"]);
        git_in(dir.path(), &["commit", "-q", "-m", "kept"]);
        fs::create_dir(dir.path().join("target")).unwrap();
        let git = Git::locate().unwrap();

        assert!(!burst_of(&["target/debug/app", "build.log"]).matters(&git, dir.path()));
        assert!(!burst_of(&["new\nline.log"]).matters(&git, dir.path()));
        assert!(burst_of(&["target/debug/app", "src/main.rs"]).matters(&git, dir.path()));
        assert!(burst_of(&["kept.log"]).matters(&git, dir.path()));
        assert!(burst_of(&[":(top)x.txt"]).matters(&git, dir.path()));
        assert!(!Burst::default().matters(&git, dir.path()));
        assert!(
            Burst {
                git_changed: true,
                ..Burst::default()
            }
            .matters(&git, dir.path())
        );
    }

    /// Waits until `count` reaches `expected`, or the patience runs out.
    fn wait_for(count: &AtomicUsize, expected: usize) -> bool {
        let started = Instant::now();
        while started.elapsed() < PATIENCE {
            if count.load(Ordering::SeqCst) >= expected {
                return true;
            }
            thread::sleep(Duration::from_millis(50));
        }
        false
    }

    #[test]
    fn reports_a_change_of_a_watched_repository_until_unwatched() {
        let dir = tempfile::tempdir().unwrap();
        git_in(dir.path(), &["init", "-q"]);
        let path = dir.path().to_str().unwrap().to_owned();
        let watchers = Watchers::default();
        let count = Arc::new(AtomicUsize::new(0));
        let seen = Arc::clone(&count);
        watchers
            .watch(&Git::locate().unwrap(), &path, move || {
                seen.fetch_add(1, Ordering::SeqCst);
            })
            .unwrap();

        fs::write(dir.path().join("new file.txt"), "x").unwrap();

        assert!(wait_for(&count, 1), "no change was reported");
        watchers.unwatch(&path);
        assert!(watchers.watching.lock().unwrap().is_empty());
    }

    #[test]
    fn watching_twice_keeps_one_watcher() {
        let dir = tempfile::tempdir().unwrap();
        git_in(dir.path(), &["init", "-q"]);
        let path = dir.path().to_str().unwrap();
        let watchers = Watchers::default();
        let git = Git::locate().unwrap();

        watchers.watch(&git, path, || {}).unwrap();
        watchers.watch(&git, path, || {}).unwrap();

        assert_eq!(watchers.watching.lock().unwrap().len(), 1);
    }

    #[test]
    fn refuses_a_folder_outside_any_repository() {
        let dir = tempfile::tempdir().unwrap();
        let watchers = Watchers::default();

        let error = watchers
            .watch(&Git::locate().unwrap(), dir.path().to_str().unwrap(), || {})
            .unwrap_err();

        assert_eq!(error.kind, GitErrorKind::NotARepository);
        assert!(watchers.watching.lock().unwrap().is_empty());
    }
}

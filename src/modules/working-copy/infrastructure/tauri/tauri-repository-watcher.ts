import { listen } from "@tauri-apps/api/event"

import type { RepositoryPath } from "@/modules/repositories"

import type {
  RepositoryWatcher,
  StopWatching,
} from "../../application/ports/repository-watcher"
import { askRust } from "./answer"
import { nothingDto, repositoryChangedDto } from "./dto"

/** The event src-tauri/src/commands.rs sends after a watched change. */
const REPOSITORY_CHANGED = "repository-changed"

const nothing = (): void => undefined

/** What is known of one repository's watch. */
interface Watch {
  readonly listeners: Set<() => void>
  /** Whether Rust watches it, as far as the last finished call says. */
  watching: boolean
  /** Rust's calls for this repository, one after the other. */
  queue: Promise<void>
}

/**
 * Watches through src-tauri/src/watcher.rs. Rust watches each repository
 * once, however many here wait on it. A watch ended while another starts
 * (a tab's screen mounted again) must not leave Rust unwatching: each call
 * to Rust runs after the last one, and does what the listeners then need.
 */
export class TauriRepositoryWatcher implements RepositoryWatcher {
  readonly #watches = new Map<string, Watch>()
  #listening: Promise<unknown> | null = null

  async watch(
    repository: RepositoryPath,
    onChange: () => void
  ): Promise<StopWatching> {
    const watch = this.#watchOf(repository)
    // Its own entry, even for a listener given twice.
    const subscription = () => {
      onChange()
    }
    watch.listeners.add(subscription)
    try {
      await this.#listen()
      await this.#reconcile(repository, watch)
    } catch (cause: unknown) {
      watch.listeners.delete(subscription)
      throw cause
    }
    let stopped = false
    return async () => {
      if (stopped) {
        return
      }
      stopped = true
      watch.listeners.delete(subscription)
      await this.#reconcile(repository, watch)
    }
  }

  #watchOf(repository: RepositoryPath): Watch {
    const existing = this.#watches.get(repository)
    if (existing !== undefined) {
      return existing
    }
    const watch: Watch = {
      listeners: new Set(),
      watching: false,
      queue: Promise.resolve(),
    }
    this.#watches.set(repository, watch)
    return watch
  }

  /** Brings Rust in line with the listeners, after its previous call. */
  #reconcile(repository: RepositoryPath, watch: Watch): Promise<void> {
    const next = watch.queue.then(async () => {
      const wanted = watch.listeners.size > 0
      if (wanted === watch.watching) {
        return
      }
      await askRust(
        wanted ? "watch_repository" : "unwatch_repository",
        { path: repository },
        nothingDto,
        nothing
      )
      watch.watching = wanted
    })
    // A failed call fails its caller only; the next one still runs.
    watch.queue = next.catch(nothing)
    return next
  }

  /** One event listener for every repository, set up on the first watch. */
  #listen(): Promise<unknown> {
    this.#listening ??= listen<unknown>(REPOSITORY_CHANGED, ({ payload }) => {
      this.#notify(payload)
    }).catch((cause: unknown) => {
      // The next watch tries again rather than failing for good.
      this.#listening = null
      throw cause
    })
    return this.#listening
  }

  /**
   * A payload that does not parse names no repository: every repository
   * watched may have changed, which reading them again is safe for.
   */
  #notify(payload: unknown): void {
    const parsed = repositoryChangedDto.safeParse(payload)
    const listeners = parsed.success
      ? [...(this.#watches.get(parsed.data.path)?.listeners ?? [])]
      : [...this.#watches.values()].flatMap(({ listeners: set }) => [...set])
    for (const listener of listeners) {
      listener()
    }
  }
}

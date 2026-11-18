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

/**
 * Watches through src-tauri/src/watcher.rs. Rust watches each repository
 * once, however many here wait on it; the last one stopping stops Rust.
 */
export class TauriRepositoryWatcher implements RepositoryWatcher {
  readonly #listeners = new Map<string, Set<() => void>>()
  #listening: Promise<unknown> | null = null

  async watch(
    repository: RepositoryPath,
    onChange: () => void
  ): Promise<StopWatching> {
    await this.#listen()
    await askRust("watch_repository", { path: repository }, nothingDto, nothing)
    const listeners = this.#listeners.get(repository) ?? new Set()
    // Its own entry, even for a listener given twice.
    const subscription = () => {
      onChange()
    }
    listeners.add(subscription)
    this.#listeners.set(repository, listeners)
    let stopped = false
    return async () => {
      if (stopped) {
        return
      }
      stopped = true
      listeners.delete(subscription)
      if (listeners.size === 0) {
        this.#listeners.delete(repository)
        await askRust(
          "unwatch_repository",
          { path: repository },
          nothingDto,
          nothing
        )
      }
    }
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
      ? [...(this.#listeners.get(parsed.data.path) ?? [])]
      : [...this.#listeners.values()].flatMap((set) => [...set])
    for (const listener of listeners) {
      listener()
    }
  }
}

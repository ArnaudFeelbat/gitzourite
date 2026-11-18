import { describe, expect, it, vi } from "vitest"

import type { RepositoryPath } from "@/modules/repositories"

import type { RepositoryWatcher } from "./repository-watcher"

export interface RepositoryWatcherFixture {
  readonly watcher: RepositoryWatcher
  readonly repository: RepositoryPath
  readonly other: RepositoryPath
  /** Changes `repository` as an editor or a terminal would. */
  readonly changeOutside: (repository: RepositoryPath) => Promise<void>
}

/** What every RepositoryWatcher must do, whatever watches behind it. */
export function describeRepositoryWatcherContract(
  createFixture: () => RepositoryWatcherFixture
): void {
  describe("RepositoryWatcher contract", () => {
    it("says when the watched repository changes, and only that one", async () => {
      const { watcher, repository, other, changeOutside } = createFixture()
      const onChange = vi.fn()
      await watcher.watch(repository, onChange)

      // The other repository changes first: had it been reported, it would
      // be by the time the watched one is.
      await changeOutside(other)
      await changeOutside(repository)

      await vi.waitFor(() => {
        expect(onChange).toHaveBeenCalled()
      })
      expect(onChange).toHaveBeenCalledTimes(1)
    })

    it("says nothing more once stopped", async () => {
      const { watcher, repository, changeOutside } = createFixture()
      const stopped = vi.fn()
      const kept = vi.fn()
      const stop = await watcher.watch(repository, stopped)
      await watcher.watch(repository, kept)

      await stop()
      await changeOutside(repository)

      await vi.waitFor(() => {
        expect(kept).toHaveBeenCalled()
      })
      expect(stopped).not.toHaveBeenCalled()
    })

    it("stops twice without failing", async () => {
      const { watcher, repository } = createFixture()
      const stop = await watcher.watch(repository, vi.fn())

      await stop()
      await expect(stop()).resolves.toBeUndefined()
    })
  })
}

import type { RepositoryPath } from "@/modules/repositories"
import type { MockGitWorld } from "@/shared/infrastructure/mock/mock-git-world"

import type {
  RepositoryWatcher,
  StopWatching,
} from "../../application/ports/repository-watcher"

/**
 * Reports the changes the shared world says were made outside the app
 * (`MockGitWorld.changedOutside`), as the file watcher would.
 */
export class MockRepositoryWatcher implements RepositoryWatcher {
  readonly #world: MockGitWorld

  constructor(world: MockGitWorld) {
    this.#world = world
  }

  watch(
    repository: RepositoryPath,
    onChange: () => void
  ): Promise<StopWatching> {
    const stop = this.#world.watch(repository, onChange)
    return Promise.resolve(() => {
      stop()
      return Promise.resolve()
    })
  }
}

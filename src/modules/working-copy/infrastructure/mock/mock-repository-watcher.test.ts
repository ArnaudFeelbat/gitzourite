import { MockGitWorld } from "@/shared/infrastructure/mock/mock-git-world"
import { fictionalRepository } from "@/test/branches"

import { describeRepositoryWatcherContract } from "../../application/ports/repository-watcher.contract"
import { MockRepositoryWatcher } from "./mock-repository-watcher"

describeRepositoryWatcherContract(() => {
  const world = new MockGitWorld()
  return {
    watcher: new MockRepositoryWatcher(world),
    repository: fictionalRepository("canopee"),
    other: fictionalRepository("gitzourite"),
    changeOutside: (repository) => {
      world.changedOutside(repository)
      return Promise.resolve()
    },
  }
})

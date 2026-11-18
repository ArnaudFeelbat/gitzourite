import { realClock, type MockClock } from "./mock-clock"
import { MockGitWorld } from "./mock-git-world"

/**
 * What every module's mock adapters share in one container: the fictional
 * repositories, and the clock their waits run on.
 */
export interface MockEnvironment {
  readonly world: MockGitWorld
  readonly clock: MockClock
}

/** A fresh fictional world; waits take real time unless `clock` says not. */
export function createMockEnvironment(clock = realClock): MockEnvironment {
  return { world: new MockGitWorld(), clock }
}

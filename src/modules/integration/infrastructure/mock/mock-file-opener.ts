import type { RepositoryPath } from "@/modules/repositories"
import type { MockClock } from "@/shared/infrastructure/mock/mock-clock"

import type { FileOpener } from "../../application/ports/file-opener"

/** As quick as asking the system to open a file. */
const MOCK_OPEN_LATENCY = 60

/** A file the mock was asked to open. */
interface OpenedFile {
  readonly repository: RepositoryPath
  readonly path: string
}

/**
 * Opens nothing: there is no editor on the fictional machine. It records
 * each request, so a test can see what would have opened.
 */
export class MockFileOpener implements FileOpener {
  readonly #clock: MockClock
  readonly #opened: OpenedFile[] = []

  constructor(clock: MockClock) {
    this.#clock = clock
  }

  /** What was asked to open, in order. */
  get opened(): readonly OpenedFile[] {
    return this.#opened
  }

  async open(repository: RepositoryPath, path: string): Promise<void> {
    await this.#clock.sleep(MOCK_OPEN_LATENCY)
    this.#opened.push({ repository, path })
  }
}

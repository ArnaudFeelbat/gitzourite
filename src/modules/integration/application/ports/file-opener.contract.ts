import { describe, expect, it } from "vitest"

import type { RepositoryPath } from "@/modules/repositories"

import type { FileOpener } from "./file-opener"

export interface FileOpenerFixture {
  readonly opener: FileOpener
  readonly repository: RepositoryPath
  /** A file of its work tree. */
  readonly file: string
}

/** What every FileOpener must do, whatever opens the file behind it. */
export function describeFileOpenerContract(
  createFixture: () => FileOpenerFixture
): void {
  describe("FileOpener contract", () => {
    it("opens a file of the work tree", async () => {
      const { opener, repository, file } = createFixture()

      await expect(opener.open(repository, file)).resolves.toBeUndefined()
    })
  })
}

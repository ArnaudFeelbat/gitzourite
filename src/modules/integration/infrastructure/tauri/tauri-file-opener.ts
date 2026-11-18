import type { RepositoryPath } from "@/modules/repositories"

import type { FileOpener } from "../../application/ports/file-opener"
import { askRust } from "./answer"
import { nothingDto } from "./dto"

/**
 * Opens a work-tree file through src-tauri/src/commands.rs, which checks
 * the path stays inside the work tree before the system opens it.
 */
export class TauriFileOpener implements FileOpener {
  async open(repository: RepositoryPath, path: string): Promise<void> {
    await askRust(
      "open_file",
      { path: repository, file: path },
      nothingDto,
      () => undefined
    )
  }
}

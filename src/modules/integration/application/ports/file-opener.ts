import type { RepositoryPath } from "@/modules/repositories"

/**
 * Opens a file of the work tree in the system's default app, the external
 * editor conflicts are resolved in. Rejects with a GatewayError.
 */
export interface FileOpener {
  open(repository: RepositoryPath, path: string): Promise<void>
}

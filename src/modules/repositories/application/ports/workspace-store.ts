import type { RepositoryWorkspace } from "../../domain/workspace"

/**
 * Keeps the open tabs and recent repositories between launches. What it
 * cannot read loads as the empty workspace: a lost list of tabs must not
 * keep the app from starting. Fails by rejecting with a GatewayError.
 */
export interface WorkspaceStore {
  load(): Promise<RepositoryWorkspace>
  save(workspace: RepositoryWorkspace): Promise<void>
}

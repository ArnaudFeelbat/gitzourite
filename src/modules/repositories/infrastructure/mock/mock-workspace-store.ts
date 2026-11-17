import type { WorkspaceStore } from "../../application/ports/workspace-store"
import {
  EMPTY_WORKSPACE,
  type RepositoryWorkspace,
} from "../../domain/workspace"

/** Keeps the workspace in memory, for as long as the page lives. */
export class MockWorkspaceStore implements WorkspaceStore {
  #kept: RepositoryWorkspace

  constructor(initial: RepositoryWorkspace = EMPTY_WORKSPACE) {
    this.#kept = initial
  }

  load(): Promise<RepositoryWorkspace> {
    return Promise.resolve(this.#kept)
  }

  save(workspace: RepositoryWorkspace): Promise<void> {
    this.#kept = workspace
    return Promise.resolve()
  }
}

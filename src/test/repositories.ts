import type { RepositoryOverrides } from "@/modules/repositories/composition"
import type { FolderPurpose } from "@/modules/repositories/application/ports/folder-picker"
import type { KnownRepository } from "@/modules/repositories/domain/repository"
import type { RepositoryWorkspace } from "@/modules/repositories/domain/workspace"
import { MOCK_FOLDER_CHOICES } from "@/modules/repositories/infrastructure/mock/mock-machine"
import {
  MockFolderPicker,
  type MockFolderAnswer,
} from "@/modules/repositories/infrastructure/mock/mock-folder-picker"
import { MockWorkspaceStore } from "@/modules/repositories/infrastructure/mock/mock-workspace-store"

interface InstantRepositoriesOptions {
  /** What was kept at the last launch; nothing by default. */
  readonly kept?: RepositoryWorkspace
  /** What the person picks, per purpose; the mock's choices by default. */
  readonly picks?: Partial<Record<FolderPurpose, readonly MockFolderAnswer[]>>
}

/**
 * The repositories' mocks a UI test sets up: the workspace kept and the
 * folders picked. The locator is the container's, on the test's world.
 */
export function instantRepositories({
  kept,
  picks = {},
}: InstantRepositoriesOptions = {}): Pick<
  RepositoryOverrides,
  "folders" | "workspace"
> {
  return {
    folders: new MockFolderPicker({ ...MOCK_FOLDER_CHOICES, ...picks }),
    workspace: new MockWorkspaceStore(kept),
  }
}

/** A repository as the workspace remembers it. */
export function known({ path, name }: KnownRepository): KnownRepository {
  return { path, name }
}

import type { RepositoryOverrides } from "@/modules/repositories/composition"
import type { FolderPurpose } from "@/modules/repositories/application/ports/folder-picker"
import type { KnownRepository } from "@/modules/repositories/domain/repository"
import type { RepositoryWorkspace } from "@/modules/repositories/domain/workspace"
import {
  instantClock,
  MOCK_FOLDER_CHOICES,
  MockMachine,
} from "@/modules/repositories/infrastructure/mock/mock-machine"
import {
  MockFolderPicker,
  type MockFolderAnswer,
} from "@/modules/repositories/infrastructure/mock/mock-folder-picker"
import { MockRepositoryLocator } from "@/modules/repositories/infrastructure/mock/mock-repository-locator"
import { MockWorkspaceStore } from "@/modules/repositories/infrastructure/mock/mock-workspace-store"

interface InstantRepositoriesOptions {
  /** What was kept at the last launch; nothing by default. */
  readonly kept?: RepositoryWorkspace
  /** What the person picks, per purpose; the mock's choices by default. */
  readonly picks?: Partial<Record<FolderPurpose, readonly MockFolderAnswer[]>>
}

/** The repositories' mocks, answering at once, for UI tests. */
export function instantRepositories({
  kept,
  picks = {},
}: InstantRepositoriesOptions = {}): Required<RepositoryOverrides> {
  return {
    locator: new MockRepositoryLocator(new MockMachine(), instantClock),
    folders: new MockFolderPicker({ ...MOCK_FOLDER_CHOICES, ...picks }),
    workspace: new MockWorkspaceStore(kept),
  }
}

/** A repository as the workspace remembers it. */
export function known({ path, name }: KnownRepository): KnownRepository {
  return { path, name }
}

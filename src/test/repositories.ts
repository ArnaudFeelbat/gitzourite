import type { RepositoryOverrides } from "@/modules/repositories/composition"
import { parseFolderPath } from "@/modules/repositories/domain/path"
import type { FolderPurpose } from "@/modules/repositories/application/ports/folder-picker"
import type { KnownRepository } from "@/modules/repositories/domain/repository"
import type { RepositoryWorkspace } from "@/modules/repositories/domain/workspace"
import {
  MOCK_FOLDER_CHOICES,
  MockMachine,
} from "@/modules/repositories/infrastructure/mock/mock-machine"
import {
  MockFolderPicker,
  type MockFolderAnswer,
} from "@/modules/repositories/infrastructure/mock/mock-folder-picker"
import { MockRepositoryLocator } from "@/modules/repositories/infrastructure/mock/mock-repository-locator"
import { MockWorkspaceStore } from "@/modules/repositories/infrastructure/mock/mock-workspace-store"
import { MockWorktrees } from "@/modules/repositories/infrastructure/mock/mock-worktrees"
import { parseBranchName } from "@/shared/domain"
import { instantClock } from "@/shared/infrastructure/mock/mock-clock"
import type { MockEnvironment } from "@/shared/infrastructure/mock/mock-environment"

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

/**
 * The repositories' locator and work trees on `mocks`' world, one machine
 * between them, with a work tree linked to `repository` at `worktree`
 * checking `branch` out: it opens as a repository, and is listed.
 */
export async function withLinkedWorktree(
  mocks: MockEnvironment,
  {
    repository,
    worktree,
    branch,
  }: {
    readonly repository: KnownRepository
    readonly worktree: string
    readonly branch: string
  }
): Promise<Pick<RepositoryOverrides, "locator" | "worktrees">> {
  const machine = new MockMachine()
  const worktrees = new MockWorktrees(machine, mocks.world, instantClock)
  const destination = parseFolderPath(worktree)
  const name = parseBranchName(branch)
  if (destination === null || name === null) throw new Error("fixture")
  const added = await worktrees.add({
    repository: repository.path,
    destination,
    start: { kind: "branch", branch: name },
  })
  if (!added.ok) throw new Error(`fixture: ${added.error.kind}`)
  return {
    locator: new MockRepositoryLocator(machine, mocks.world, instantClock),
    worktrees,
  }
}

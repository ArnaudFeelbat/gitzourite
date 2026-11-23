import {
  parseFolderPath,
  parseRepositoryPath,
  type FolderPath,
  type RepositoryPath,
} from "../../domain/path"
import type { FolderPurpose } from "../../application/ports/folder-picker"
import type { KnownRepository } from "../../domain/repository"
import type { RepositoryWorkspace } from "../../domain/workspace"

function folder(text: string): FolderPath {
  const parsed = parseFolderPath(text)
  if (parsed === null) {
    throw new Error(`The mock's folder ${text} is not absolute`)
  }
  return parsed
}

function repositoryPath(text: string): RepositoryPath {
  const parsed = parseRepositoryPath(text)
  if (parsed === null) {
    throw new Error(`The mock's repository ${text} is not absolute`)
  }
  return parsed
}

// The fictional machine's folders.
export const MOCK_PROJECTS = folder("/Users/vous/Projets")
const MOCK_DOCUMENTS = folder("/Users/vous/Documents")

function repositoryAt(name: string): KnownRepository {
  return { path: repositoryPath(`${MOCK_PROJECTS}/${name}`), name }
}

/**
 * One repository per kind of HEAD, so every toolbar state can be seen; the
 * shared fictional world holds their commits and HEAD, chosen by name.
 */
export const MOCK_REPOSITORIES = {
  gitzourite: repositoryAt("gitzourite"),
  canopee: repositoryAt("canopee"),
  lanterne: repositoryAt("lanterne"),
  brouillon: repositoryAt("brouillon"),
} as const

/** A recent repository whose folder was deleted since. */
export const MOCK_GONE_REPOSITORY: KnownRepository = {
  path: repositoryPath(`${MOCK_PROJECTS}/archive-2019`),
  name: "archive-2019",
}

/**
 * What the machine holds: repositories, and folders that exist but are in
 * no repository. Clones add to it, so cloning twice into one folder fails
 * as it would for real.
 */
export class MockMachine {
  readonly #repositories = new Map<string, KnownRepository>(
    Object.values(MOCK_REPOSITORIES).map((repository) => [
      repository.path,
      repository,
    ])
  )
  readonly #plainFolders = new Set<string>([
    "/Users/vous",
    MOCK_PROJECTS,
    MOCK_DOCUMENTS,
  ])

  /** The repository holding `folder`, at its root or in a subfolder. */
  repositoryHolding(folder: FolderPath): KnownRepository | null {
    // Two brands of one string: compared as the paths they both are.
    const path: string = folder
    for (const repository of this.#repositories.values()) {
      if (path === repository.path || path.startsWith(`${repository.path}/`)) {
        return repository
      }
    }
    return null
  }

  /** Whether `folder` exists and holds anything. */
  isOccupied(folder: FolderPath): boolean {
    const inside = `${folder}/`
    return (
      this.#plainFolders.has(folder) ||
      this.repositoryHolding(folder) !== null ||
      [...this.#repositories.keys()].some((path) => path.startsWith(inside))
    )
  }

  add(repository: KnownRepository): void {
    this.#repositories.set(repository.path, repository)
  }

  /** Deletes the repository at `path`, its folder with it. */
  remove(path: RepositoryPath): void {
    this.#repositories.delete(path)
  }
}

/**
 * What the person picks in the mock's folder picker, in turn, per purpose:
 * each kind of repository, a subfolder, then a folder in no repository, so
 * every outcome of opening can be tried in `pnpm dev`.
 */
export const MOCK_FOLDER_CHOICES: Readonly<
  Record<FolderPurpose, readonly FolderPath[]>
> = {
  "open-repository": [
    folder(MOCK_REPOSITORIES.gitzourite.path),
    folder(`${MOCK_REPOSITORIES.canopee.path}/src/components`),
    folder(MOCK_REPOSITORIES.lanterne.path),
    folder(MOCK_REPOSITORIES.brouillon.path),
    MOCK_DOCUMENTS,
  ],
  "clone-destination": [MOCK_PROJECTS],
  "worktree-destination": [MOCK_PROJECTS],
}

/** The workspace `pnpm dev` starts with: no tab, a few recents, one gone. */
export const MOCK_NOMINAL_WORKSPACE: RepositoryWorkspace = {
  tabs: [],
  activePath: null,
  recents: [
    MOCK_REPOSITORIES.canopee,
    MOCK_REPOSITORIES.gitzourite,
    MOCK_GONE_REPOSITORY,
    MOCK_REPOSITORIES.lanterne,
  ],
}

import {
  parseFolderPath,
  parseRepositoryPath,
  type FolderPath,
  type RepositoryPath,
} from "../../domain/path"
import type { FolderPurpose } from "../../application/ports/folder-picker"
import type { KnownRepository, Repository } from "../../domain/repository"
import type { RepositoryWorkspace } from "../../domain/workspace"

/** Waits, so the mocks take the time the real side would. */
export interface MockClock {
  sleep(milliseconds: number): Promise<void>
}

export const realClock: MockClock = {
  sleep: (milliseconds) =>
    new Promise((resolve) => {
      setTimeout(resolve, milliseconds)
    }),
}

/** For tests: every wait is over at once. */
export const instantClock: MockClock = {
  sleep: () => Promise.resolve(),
}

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

function repositoryAt(name: string, head: Repository["head"]): Repository {
  return {
    path: repositoryPath(`${MOCK_PROJECTS}/${name}`),
    name,
    head,
  }
}

/** One repository per kind of HEAD, so every toolbar state can be seen. */
export const MOCK_REPOSITORIES = {
  gitzourite: repositoryAt("gitzourite", { kind: "branch", name: "main" }),
  canopee: repositoryAt("canopee", { kind: "branch", name: "feat/onglets" }),
  lanterne: repositoryAt("lanterne", {
    kind: "detached",
    sha: "9f3c2a1e5b7d4c8f0a6e2b1d3c5f7a9e8b0d2c4f",
  }),
  brouillon: repositoryAt("brouillon", { kind: "unborn", branch: "main" }),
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
  readonly #repositories = new Map<string, Repository>(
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
  repositoryHolding(folder: FolderPath): Repository | null {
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

  add(repository: Repository): void {
    this.#repositories.set(repository.path, repository)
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
  ].map(({ path, name }) => ({ path, name })),
}

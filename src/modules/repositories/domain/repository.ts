import type { RepositoryPath } from "./path"

/** What HEAD points at. */
export type Head =
  | { readonly kind: "branch"; readonly name: string }
  | { readonly kind: "detached"; readonly sha: string }
  /** A branch with no commit yet, as in a freshly initialised repository. */
  | { readonly kind: "unborn"; readonly branch: string }

/** An open work tree, as git describes it now. */
export interface Repository {
  readonly path: RepositoryPath
  /** The root folder's name. */
  readonly name: string
  readonly head: Head
}

/**
 * A repository as the workspace remembers it between launches: where it is
 * and what it is called, not its HEAD, which changes behind the app's back.
 */
export interface KnownRepository {
  readonly path: RepositoryPath
  readonly name: string
}

export function knownRepositoryOf(repository: Repository): KnownRepository {
  return { path: repository.path, name: repository.name }
}

// What git itself abbreviates a commit to, by default.
const SHORT_SHA_LENGTH = 7

export function shortSha(sha: string): string {
  return sha.slice(0, SHORT_SHA_LENGTH)
}

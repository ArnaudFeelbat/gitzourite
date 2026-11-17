import type { Result } from "@/shared/domain"

import type { CloneUrl } from "../../domain/clone-url"
import type { FolderPath } from "../../domain/path"
import type { Repository } from "../../domain/repository"

/** Why a folder could not be opened: it is gone, or in no repository. */
export interface OpenFailure {
  readonly kind: "not-a-repository"
}

/** The failures a clone can expect; git's own words come as `details`. */
export interface CloneFailure {
  readonly kind:
    "destination-exists" | "auth-failed" | "network" | "invalid-url"
  readonly details: string | null
}

export interface CloneRequest {
  readonly url: CloneUrl
  /** Absolute, not existing yet or an empty folder. */
  readonly destination: FolderPath
}

/**
 * Finds the repositories on this machine, and brings new ones from a
 * remote. Fails by rejecting with a GatewayError for anything else.
 */
export interface RepositoryLocator {
  /** The repository that holds `folder`, which may be any of its subfolders. */
  inspect(folder: FolderPath): Promise<Result<Repository, OpenFailure>>
  clone(request: CloneRequest): Promise<Result<Repository, CloneFailure>>
}

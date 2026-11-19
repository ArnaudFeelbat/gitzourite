import type { RepositoryPath } from "@/modules/repositories"

import type { RemoteOrigin } from "../../domain/github-repository"

/**
 * Which host a local repository's `origin` remote names: the pull requests
 * of a GitHub one can be listed. Rejects with a GatewayError when the path
 * is no repository.
 */
export interface RepositoryOrigin {
  originOf(repository: RepositoryPath): Promise<RemoteOrigin>
}

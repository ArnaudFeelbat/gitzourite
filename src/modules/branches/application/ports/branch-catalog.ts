import type { RepositoryPath } from "@/modules/repositories"

import type { BranchList } from "../../domain/branch"

/** Reads a repository's branches. Fails by rejecting with a GatewayError. */
export interface BranchCatalog {
  list(repository: RepositoryPath): Promise<BranchList>
}

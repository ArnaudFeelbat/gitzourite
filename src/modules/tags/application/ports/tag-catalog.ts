import type { RepositoryPath } from "@/modules/repositories"

import type { Tag } from "../../domain/tag"

/** The local tags. A failure rejects with a GatewayError. */
export interface TagCatalog {
  /** In refname order; a tag of anything but a commit is left out. */
  list(repository: RepositoryPath): Promise<readonly Tag[]>
}

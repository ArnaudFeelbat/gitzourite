import type { RepositoryPath } from "@/modules/repositories"
import type { Result } from "@/shared/domain"

import type { DeleteTagFailure, DeleteTagRequest } from "../../domain/tag"

/**
 * Changes the tags. An outcome git may answer is a `Result`; anything else
 * rejects with a GatewayError.
 */
export interface TagOperations {
  /**
   * Deletes a tag locally, on `origin` (with the user's own credentials),
   * or both: `origin` first, and only once it was seen to hold the tag.
   * Answers the request done.
   */
  delete(
    repository: RepositoryPath,
    request: DeleteTagRequest
  ): Promise<Result<DeleteTagRequest, DeleteTagFailure>>
}

import type { RepositoryPath } from "@/modules/repositories"
import type { Result } from "@/shared/domain"

import type { MergeMode, MergePreview, MergeSource } from "../../domain/merge"
import type { IntegrationOutcome, MergeFailure } from "../../domain/outcome"

/**
 * Merges a branch into the one checked out. An outcome git may answer is a
 * `Result`; anything else (the source is HEAD's branch or is gone, HEAD has
 * no commit) rejects with a GatewayError.
 */
export interface Merger {
  /** What merging `source` would bring in. */
  preview(
    repository: RepositoryPath,
    source: MergeSource
  ): Promise<MergePreview>
  merge(
    repository: RepositoryPath,
    source: MergeSource,
    mode: MergeMode
  ): Promise<Result<IntegrationOutcome, MergeFailure>>
}

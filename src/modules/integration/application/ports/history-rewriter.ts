import type { CommitSha } from "@/modules/history"
import type { RepositoryPath } from "@/modules/repositories"
import type { Result } from "@/shared/domain"

import type { IntegrationOutcome } from "../../domain/outcome"
import type {
  RebaseFailure,
  RewordFailure,
  RewordRequest,
  RewriteRefusal,
  RewriteRequest,
  RewriteTarget,
  Rewritten,
} from "../../domain/rewriting"

/**
 * Rewrites the history of the branch checked out, from a commit of its
 * first-parent line up to HEAD. A reword touches neither the index nor the
 * work tree; a drop or a move rebases, needs a clean work tree, and may
 * stop on conflicts, the rebase then in progress until it is continued or
 * aborted. A refusal git may answer is a `Result`; anything else (a commit
 * gone) rejects with a GatewayError.
 */
export interface HistoryRewriter {
  /**
   * The commit's message, and whether a remote branch holds it, when it
   * may be rewritten now.
   */
  rewriteTarget(
    repository: RepositoryPath,
    commit: CommitSha
  ): Promise<Result<RewriteTarget, RewriteRefusal>>
  /** Gives the commit a new message, its descendants rewritten on top. */
  reword(
    repository: RepositoryPath,
    request: RewordRequest
  ): Promise<Result<Rewritten, RewordFailure>>
  /** Takes the commit out, the commits after it rebased onto its parent. */
  drop(
    repository: RepositoryPath,
    request: RewriteRequest
  ): Promise<Result<IntegrationOutcome, RebaseFailure>>
  /** Swaps the commit with its parent, which becomes the newer of the two. */
  moveDown(
    repository: RepositoryPath,
    request: RewriteRequest
  ): Promise<Result<IntegrationOutcome, RebaseFailure>>
}

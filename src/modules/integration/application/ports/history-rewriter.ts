import type { CommitSha } from "@/modules/history"
import type { RepositoryPath } from "@/modules/repositories"
import type { Result } from "@/shared/domain"

import type {
  RewordFailure,
  RewordRequest,
  RewordTarget,
  RewriteRefusal,
  Rewritten,
} from "../../domain/rewriting"

/**
 * Rewrites the history of the branch checked out, from a commit of its
 * first-parent line up to HEAD, without touching the index or the work
 * tree. A refusal git may answer is a `Result`; anything else (a commit
 * gone) rejects with a GatewayError.
 */
export interface HistoryRewriter {
  /** The commit's message, when it may be reworded now. */
  rewordTarget(
    repository: RepositoryPath,
    commit: CommitSha
  ): Promise<Result<RewordTarget, RewriteRefusal>>
  /** Gives the commit a new message, its descendants rewritten on top. */
  reword(
    repository: RepositoryPath,
    request: RewordRequest
  ): Promise<Result<Rewritten, RewordFailure>>
}

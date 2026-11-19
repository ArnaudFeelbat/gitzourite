import type { CommitSha } from "@/modules/history"
import type { RepositoryPath } from "@/modules/repositories"
import { fail, succeed, type Result } from "@/shared/domain"
import { invokeCommand } from "@/shared/infrastructure/tauri-invoke"

import type { HistoryRewriter } from "../../application/ports/history-rewriter"
import type {
  RewordFailure,
  RewordRequest,
  RewordTarget,
  RewriteRefusal,
  Rewritten,
} from "../../domain/rewriting"
import { refusalOf, toDomain } from "./answer"
import { rewordTargetDto, rewrittenDto } from "./dto"
import { rewrittenFromDto } from "./mapper"

/** Why a commit cannot be rewritten; any other failure is a GatewayError. */
const REWRITE_REFUSALS = [
  "detached-head",
  "not-on-branch",
  "merge-in-range",
  "operation-in-progress",
  "unmerged-files",
] as const

/** What a reword may also answer once it runs. */
const REWORD_REFUSALS = [
  ...REWRITE_REFUSALS,
  "head-moved",
  "identity-unknown",
] as const

/** Rewrites history through src-tauri/src/commands.rs. */
export class TauriHistoryRewriter implements HistoryRewriter {
  async rewordTarget(
    repository: RepositoryPath,
    commit: CommitSha
  ): Promise<Result<RewordTarget, RewriteRefusal>> {
    const target = await invokeCommand(
      "reword_target",
      { path: repository, commit },
      rewordTargetDto
    )
    return target.ok
      ? succeed(target.value)
      : fail(refusalOf(target.error, REWRITE_REFUSALS))
  }

  async reword(
    repository: RepositoryPath,
    { branch, commit, message }: RewordRequest
  ): Promise<Result<Rewritten, RewordFailure>> {
    const head = await invokeCommand(
      "reword_commit",
      {
        path: repository,
        branch,
        commit,
        message: {
          summary: message.summary,
          description: message.description === "" ? null : message.description,
        },
      },
      rewrittenDto
    )
    return head.ok
      ? succeed(toDomain(head.value, rewrittenFromDto))
      : fail(refusalOf(head.error, REWORD_REFUSALS))
  }
}

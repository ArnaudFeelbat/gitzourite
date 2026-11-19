import type { CommitSha } from "@/modules/history"
import type { RepositoryPath } from "@/modules/repositories"
import { fail, succeed, type Result } from "@/shared/domain"
import { invokeCommand } from "@/shared/infrastructure/tauri-invoke"

import type { HistoryRewriter } from "../../application/ports/history-rewriter"
import type { IntegrationOutcome } from "../../domain/outcome"
import type {
  RebaseFailure,
  RewordFailure,
  RewordRequest,
  RewriteTarget,
  RewriteRefusal,
  RewriteRequest,
  Rewritten,
} from "../../domain/rewriting"
import { refusalOf, toDomain } from "./answer"
import { outcomeDto, rewriteTargetDto, rewrittenDto } from "./dto"
import { outcomeFromDto, rewrittenFromDto } from "./mapper"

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

/** What a drop or a move may also answer before its rebase starts. */
const REBASE_REFUSALS = [
  ...REWRITE_REFUSALS,
  "head-moved",
  "identity-unknown",
  "dirty-working-tree",
  "root-commit",
  "would-overwrite",
] as const

/** Rewrites history through src-tauri/src/commands.rs. */
export class TauriHistoryRewriter implements HistoryRewriter {
  async rewriteTarget(
    repository: RepositoryPath,
    commit: CommitSha
  ): Promise<Result<RewriteTarget, RewriteRefusal>> {
    const target = await invokeCommand(
      "rewrite_target",
      { path: repository, commit },
      rewriteTargetDto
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

  drop(
    repository: RepositoryPath,
    request: RewriteRequest
  ): Promise<Result<IntegrationOutcome, RebaseFailure>> {
    return rebase("drop_commit", repository, request)
  }

  moveDown(
    repository: RepositoryPath,
    request: RewriteRequest
  ): Promise<Result<IntegrationOutcome, RebaseFailure>> {
    return rebase("move_commit_down", repository, request)
  }
}

/** Runs the rebasing `command` on the commit of the branch asked. */
async function rebase(
  command: "drop_commit" | "move_commit_down",
  repository: RepositoryPath,
  { branch, commit }: RewriteRequest
): Promise<Result<IntegrationOutcome, RebaseFailure>> {
  const outcome = await invokeCommand(
    command,
    { path: repository, branch, commit },
    outcomeDto
  )
  return outcome.ok
    ? succeed(toDomain(outcome.value, outcomeFromDto))
    : fail(refusalOf(outcome.error, REBASE_REFUSALS))
}

import type { CommitSha } from "@/modules/history"
import type { RepositoryPath } from "@/modules/repositories"
import { fail, succeed, type Result } from "@/shared/domain"
import { invokeCommand } from "@/shared/infrastructure/tauri-invoke"

import type { Reverter } from "../../application/ports/reverter"
import type { IntegrationOutcome, RevertFailure } from "../../domain/outcome"
import { refusalOf, toDomain } from "./answer"
import { outcomeDto } from "./dto"
import { outcomeFromDto } from "./mapper"

/** The refusals a revert expects; any other failure is a GatewayError. */
const REVERT_REFUSALS = [
  "would-overwrite",
  "nothing-to-commit",
  "hook-failed",
  "operation-in-progress",
  "unmerged-files",
] as const

/** Reverts through src-tauri/src/commands.rs. */
export class TauriReverter implements Reverter {
  async revert(
    repository: RepositoryPath,
    commit: CommitSha
  ): Promise<Result<IntegrationOutcome, RevertFailure>> {
    const outcome = await invokeCommand(
      "revert_commit",
      { path: repository, commit },
      outcomeDto
    )
    return outcome.ok
      ? succeed(toDomain(outcome.value, outcomeFromDto))
      : fail(refusalOf(outcome.error, REVERT_REFUSALS))
  }
}

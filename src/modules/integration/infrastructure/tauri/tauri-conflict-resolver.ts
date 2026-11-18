import type { RepositoryPath } from "@/modules/repositories"
import { fail, succeed, type Result } from "@/shared/domain"
import { invokeCommand } from "@/shared/infrastructure/tauri-invoke"

import type { ConflictResolver } from "../../application/ports/conflict-resolver"
import type { OperationStatus } from "../../domain/operation"
import type {
  AbortFailure,
  ContinueFailure,
  IntegrationOutcome,
  ResolveFailure,
} from "../../domain/outcome"
import { askRust, refusalOf, toDomain } from "./answer"
import { nothingDto, operationStatusDto, outcomeDto } from "./dto"
import { operationStatusFromDto, outcomeFromDto } from "./mapper"

const RESOLVE_REFUSALS = ["no-operation", "not-found"] as const
const CONTINUE_REFUSALS = [
  "no-operation",
  "unmerged-files",
  "nothing-to-commit",
  "hook-failed",
] as const
const ABORT_REFUSALS = ["no-operation"] as const

/** Reads, resolves, continues and aborts through src-tauri/src/commands.rs. */
export class TauriConflictResolver implements ConflictResolver {
  status(repository: RepositoryPath): Promise<OperationStatus> {
    return askRust(
      "operation_status",
      { path: repository },
      operationStatusDto,
      operationStatusFromDto
    )
  }

  async markResolved(
    repository: RepositoryPath,
    file: string
  ): Promise<Result<null, ResolveFailure>> {
    const outcome = await invokeCommand(
      "mark_resolved",
      { path: repository, file },
      nothingDto
    )
    return outcome.ok
      ? succeed(null)
      : fail(refusalOf(outcome.error, RESOLVE_REFUSALS))
  }

  async continue(
    repository: RepositoryPath
  ): Promise<Result<IntegrationOutcome, ContinueFailure>> {
    const outcome = await invokeCommand(
      "continue_operation",
      { path: repository },
      outcomeDto
    )
    return outcome.ok
      ? succeed(toDomain(outcome.value, outcomeFromDto))
      : fail(refusalOf(outcome.error, CONTINUE_REFUSALS))
  }

  async abort(repository: RepositoryPath): Promise<Result<null, AbortFailure>> {
    const outcome = await invokeCommand(
      "abort_operation",
      { path: repository },
      nothingDto
    )
    return outcome.ok
      ? succeed(null)
      : fail(refusalOf(outcome.error, ABORT_REFUSALS))
  }
}

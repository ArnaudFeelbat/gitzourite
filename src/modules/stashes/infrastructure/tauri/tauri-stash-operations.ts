import type { CommitSha } from "@/modules/history"
import type { RepositoryPath } from "@/modules/repositories"
import { fail, succeed, type Result } from "@/shared/domain"
import { invokeCommand } from "@/shared/infrastructure/tauri-invoke"

import type { StashOperations } from "../../application/ports/stash-operations"
import type {
  StashApplyFailure,
  StashDropFailure,
  StashOutcome,
  StashPushFailure,
} from "../../domain/stash"
import { refusalOf, toDomain } from "./answer"
import { appliedDto, nothingDto } from "./dto"
import { stashOutcomeFromDto } from "./mapper"

/** The refusals each operation expects; any other failure is a GatewayError. */
const PUSH_REFUSALS = [
  "nothing-to-stash",
  "unmerged-files",
  "operation-in-progress",
] as const
const APPLY_REFUSALS = [
  "not-found",
  "would-overwrite",
  "unmerged-files",
  "operation-in-progress",
] as const
const DROP_REFUSALS = ["not-found"] as const

/** Changes the stashes through src-tauri/src/commands.rs. */
export class TauriStashOperations implements StashOperations {
  async push(
    repository: RepositoryPath
  ): Promise<Result<null, StashPushFailure>> {
    const outcome = await invokeCommand(
      "stash_push",
      { path: repository },
      nothingDto
    )
    return outcome.ok
      ? succeed(null)
      : fail(refusalOf(outcome.error, PUSH_REFUSALS))
  }

  apply(
    repository: RepositoryPath,
    sha: CommitSha
  ): Promise<Result<StashOutcome, StashApplyFailure>> {
    return this.#bringBack("stash_apply", { path: repository, sha })
  }

  pop(
    repository: RepositoryPath,
    sha: CommitSha | null
  ): Promise<Result<StashOutcome, StashApplyFailure>> {
    return this.#bringBack("stash_pop", { path: repository, sha })
  }

  async drop(
    repository: RepositoryPath,
    sha: CommitSha
  ): Promise<Result<null, StashDropFailure>> {
    const outcome = await invokeCommand(
      "stash_drop",
      { path: repository, sha },
      nothingDto
    )
    return outcome.ok
      ? succeed(null)
      : fail(refusalOf(outcome.error, DROP_REFUSALS))
  }

  async #bringBack(
    command: "stash_apply" | "stash_pop",
    args: { readonly path: RepositoryPath; readonly sha: CommitSha | null }
  ): Promise<Result<StashOutcome, StashApplyFailure>> {
    const outcome = await invokeCommand(command, args, appliedDto)
    return outcome.ok
      ? succeed(toDomain(outcome.value, stashOutcomeFromDto))
      : fail(refusalOf(outcome.error, APPLY_REFUSALS))
  }
}

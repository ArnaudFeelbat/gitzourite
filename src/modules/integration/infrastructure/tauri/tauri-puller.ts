import type { RepositoryPath } from "@/modules/repositories"
import { fail, succeed, type Result } from "@/shared/domain"
import { invokeCommand } from "@/shared/infrastructure/tauri-invoke"

import type { Puller } from "../../application/ports/puller"
import type { IntegrationOutcome, PullFailure } from "../../domain/outcome"
import type { PullIntoRequest, PullMode } from "../../domain/pull"
import { refusalOf, toDomain } from "./answer"
import { outcomeDto } from "./dto"
import { outcomeFromDto } from "./mapper"

/** The refusals a pull expects; any other failure is a GatewayError. */
const PULL_REFUSALS = [
  "no-upstream",
  "not-fast-forward",
  "would-overwrite",
  "operation-in-progress",
  "unmerged-files",
  "auth-failed",
  "network",
] as const

/** Pulls through src-tauri/src/commands.rs. */
export class TauriPuller implements Puller {
  async pullCurrent(
    repository: RepositoryPath,
    mode: PullMode
  ): Promise<Result<IntegrationOutcome, PullFailure>> {
    const outcome = await invokeCommand(
      "pull_current",
      { path: repository, mode },
      outcomeDto
    )
    return outcome.ok
      ? succeed(toDomain(outcome.value, outcomeFromDto))
      : fail(refusalOf(outcome.error, PULL_REFUSALS))
  }

  // Rust reads whether `into` is checked out itself.
  async pullInto(
    repository: RepositoryPath,
    { remote, name, into, mode }: PullIntoRequest
  ): Promise<Result<IntegrationOutcome, PullFailure>> {
    const outcome = await invokeCommand(
      "pull_branch",
      { path: repository, remote, name, into, mode },
      outcomeDto
    )
    return outcome.ok
      ? succeed(toDomain(outcome.value, outcomeFromDto))
      : fail(refusalOf(outcome.error, PULL_REFUSALS))
  }
}

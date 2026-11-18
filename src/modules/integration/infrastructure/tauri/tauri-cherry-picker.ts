import type { RepositoryPath } from "@/modules/repositories"
import { fail, succeed, type Result } from "@/shared/domain"
import { invokeCommand } from "@/shared/infrastructure/tauri-invoke"

import type { CherryPicker } from "../../application/ports/cherry-picker"
import type { CherryPickRequest } from "../../domain/cherry-pick"
import type {
  CherryPickFailure,
  IntegrationOutcome,
} from "../../domain/outcome"
import { refusalOf, toDomain } from "./answer"
import { outcomeDto } from "./dto"
import { outcomeFromDto } from "./mapper"

/** The refusals a cherry-pick expects; any other failure is a GatewayError. */
const CHERRY_PICK_REFUSALS = [
  "would-overwrite",
  "nothing-to-commit",
  "operation-in-progress",
  "unmerged-files",
] as const

/** Cherry-picks through src-tauri/src/commands.rs. */
export class TauriCherryPicker implements CherryPicker {
  async cherryPick(
    repository: RepositoryPath,
    { commits, recordOrigin }: CherryPickRequest
  ): Promise<Result<IntegrationOutcome, CherryPickFailure>> {
    const outcome = await invokeCommand(
      "cherry_pick",
      { path: repository, commits, recordOrigin },
      outcomeDto
    )
    return outcome.ok
      ? succeed(toDomain(outcome.value, outcomeFromDto))
      : fail(refusalOf(outcome.error, CHERRY_PICK_REFUSALS))
  }
}

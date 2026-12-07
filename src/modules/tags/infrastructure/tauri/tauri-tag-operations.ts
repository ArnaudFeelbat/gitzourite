import type { RepositoryPath } from "@/modules/repositories"
import { fail, succeed, type Result } from "@/shared/domain"
import {
  gatewayErrorOf,
  invokeCommand,
  type CommandFailure,
} from "@/shared/infrastructure/tauri-invoke"

import type { TagOperations } from "../../application/ports/tag-operations"
import type { DeleteTagFailure, DeleteTagRequest } from "../../domain/tag"
import { nothingDto } from "./dto"

/** Deletes tags through src-tauri/src/commands.rs. */
export class TauriTagOperations implements TagOperations {
  async delete(
    repository: RepositoryPath,
    request: DeleteTagRequest
  ): Promise<Result<DeleteTagRequest, DeleteTagFailure>> {
    const outcome = await invokeCommand(
      "delete_tag",
      { path: repository, name: request.name, place: request.place },
      nothingDto
    )
    return outcome.ok
      ? succeed(request)
      : fail(deletionFailureOf(outcome.error))
  }
}

/** The failures a deletion expects; anything else is a GatewayError. */
function deletionFailureOf(failure: CommandFailure): DeleteTagFailure {
  switch (failure.kind) {
    case "not-found":
      return { kind: "not-found" }
    case "not-on-remote":
      return { kind: "not-on-origin" }
    case "no-remote":
      return { kind: "no-remote" }
    case "rejected":
    case "auth-failed":
    case "network":
      return { kind: failure.kind, details: failure.details }
    default:
      throw gatewayErrorOf(failure)
  }
}

import { GatewayError } from "@/shared/application"
import { fail, succeed, type Result } from "@/shared/domain"
import {
  gatewayErrorOf,
  invokeCommand,
  type CommandFailure,
} from "@/shared/infrastructure/tauri-invoke"

import type {
  CloneFailure,
  CloneRequest,
  OpenFailure,
  RepositoryLocator,
} from "../../application/ports/repository-locator"
import type { FolderPath } from "../../domain/path"
import type { Repository } from "../../domain/repository"
import { repositoryDto, type RepositoryDto } from "./dto"
import { repositoryFromDto } from "./mapper"

/** Runs git through the commands of src-tauri/src/commands.rs. */
export class TauriRepositoryLocator implements RepositoryLocator {
  async inspect(folder: FolderPath): Promise<Result<Repository, OpenFailure>> {
    const outcome = await invokeCommand(
      "inspect_repository",
      { path: folder },
      repositoryDto
    )
    if (outcome.ok) {
      return succeed(toRepository(outcome.value))
    }
    if (outcome.error.kind === "not-a-repository") {
      return fail({ kind: "not-a-repository" })
    }
    throw gatewayErrorOf(outcome.error)
  }

  async clone({
    url,
    destination,
  }: CloneRequest): Promise<Result<Repository, CloneFailure>> {
    const outcome = await invokeCommand(
      "clone_repository",
      { url, destination },
      repositoryDto
    )
    if (outcome.ok) {
      return succeed(toRepository(outcome.value))
    }
    return fail(cloneFailureOf(outcome.error))
  }
}

function toRepository(dto: RepositoryDto): Repository {
  const repository = repositoryFromDto(dto)
  if (repository === null) {
    throw new GatewayError("invalid-response", {
      cause: new Error(`Rust described a relative path: ${dto.path}`),
    })
  }
  return repository
}

/** The failures a clone expects; any other one is a GatewayError. */
function cloneFailureOf(failure: CommandFailure): CloneFailure {
  switch (failure.kind) {
    case "destination-exists":
    case "auth-failed":
    case "network":
    case "invalid-url":
      return { kind: failure.kind, details: failure.details }
    default:
      throw gatewayErrorOf(failure)
  }
}

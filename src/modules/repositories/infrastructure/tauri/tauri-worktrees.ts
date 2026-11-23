import { z } from "zod"

import { GatewayError } from "@/shared/application"
import { fail, succeed, type Result } from "@/shared/domain"
import {
  gatewayErrorOf,
  invokeCommand,
  type CommandFailure,
} from "@/shared/infrastructure/tauri-invoke"

import type {
  RemoveWorktreeFailure,
  WorktreeFailure,
  Worktrees,
} from "../../application/ports/worktrees"
import type { RepositoryPath } from "../../domain/path"
import type { Repository } from "../../domain/repository"
import type {
  Worktree,
  WorktreeRemoval,
  WorktreeRequest,
} from "../../domain/worktree"
import { nothingDto, repositoryDto, worktreeDto } from "./dto"
import { repositoryFromDto, worktreeFromDto } from "./mapper"

/** Runs `git worktree` through the commands of src-tauri/src/commands.rs. */
export class TauriWorktrees implements Worktrees {
  async list(repository: RepositoryPath): Promise<readonly Worktree[]> {
    const outcome = await invokeCommand(
      "list_worktrees",
      { path: repository },
      z.array(worktreeDto)
    )
    if (!outcome.ok) {
      throw gatewayErrorOf(outcome.error)
    }
    return outcome.value.map((dto) => {
      const worktree = worktreeFromDto(dto)
      if (worktree === null) {
        throw new GatewayError("invalid-response", {
          cause: new Error(`Rust listed an unreadable work tree: ${dto.path}`),
        })
      }
      return worktree
    })
  }

  async add({
    repository,
    destination,
    start,
  }: WorktreeRequest): Promise<Result<Repository, WorktreeFailure>> {
    const outcome = await invokeCommand(
      "add_worktree",
      { path: repository, destination, start },
      repositoryDto
    )
    if (!outcome.ok) {
      return fail(worktreeFailureOf(outcome.error))
    }
    const added = repositoryFromDto(outcome.value)
    if (added === null) {
      throw new GatewayError("invalid-response", {
        cause: new Error(
          `Rust described a relative path: ${outcome.value.path}`
        ),
      })
    }
    return succeed(added)
  }

  async remove({
    repository,
    worktree,
    force,
  }: WorktreeRemoval): Promise<Result<null, RemoveWorktreeFailure>> {
    const outcome = await invokeCommand(
      "remove_worktree",
      { path: repository, worktree, force },
      nothingDto
    )
    if (outcome.ok) {
      return succeed(null)
    }
    if (outcome.error.kind === "worktree-dirty") {
      return fail({ kind: "dirty", details: outcome.error.details })
    }
    throw gatewayErrorOf(outcome.error)
  }
}

/** The refusals an add expects; any other failure is a GatewayError. */
function worktreeFailureOf(failure: CommandFailure): WorktreeFailure {
  const { details } = failure
  switch (failure.kind) {
    case "destination-exists":
      return { kind: "destination-exists", details }
    case "current-branch":
      return { kind: "branch-checked-out", details }
    case "branch-exists":
      return { kind: "branch-exists", details }
    case "invalid-branch-name":
      return { kind: "invalid-branch-name", details }
    case "not-found":
      return { kind: "start-missing", details }
    default:
      throw gatewayErrorOf(failure)
  }
}

import type { RepositoryPath } from "@/modules/repositories"
import { fail, succeed, type Result } from "@/shared/domain"
import {
  gatewayErrorOf,
  invokeCommand,
  type CommandFailure,
} from "@/shared/infrastructure/tauri-invoke"

import type { RemoteSync } from "../../application/ports/remote-sync"
import type { RemoteBranchRef } from "../../domain/branch"
import type { BranchName } from "../../domain/branch-name"
import type {
  DeleteRemoteBranchFailure,
  FetchFailure,
  ForcePushFailure,
  ForcePushRequest,
  Pushed,
  PushFailure,
  RemoteFailure,
} from "../../domain/operations"
import { toDomain } from "./answer"
import { nothingDto, pushedDto } from "./dto"
import { pushedFromDto } from "./mapper"

/** Fetches and pushes through src-tauri/src/commands.rs. */
export class TauriRemoteSync implements RemoteSync {
  async fetch(repository: RepositoryPath): Promise<Result<null, FetchFailure>> {
    const outcome = await invokeCommand(
      "fetch_all",
      { path: repository },
      nothingDto
    )
    return outcome.ok ? succeed(null) : fail(remoteFailureOf(outcome.error))
  }

  async push(
    repository: RepositoryPath,
    name: BranchName
  ): Promise<Result<Pushed, PushFailure>> {
    const outcome = await invokeCommand(
      "push_branch",
      { path: repository, name },
      pushedDto
    )
    return outcome.ok
      ? succeed(toDomain(outcome.value, pushedFromDto))
      : fail(pushFailureOf(outcome.error))
  }

  async deleteRemote(
    repository: RepositoryPath,
    branch: RemoteBranchRef
  ): Promise<Result<RemoteBranchRef, DeleteRemoteBranchFailure>> {
    const outcome = await invokeCommand(
      "delete_remote_branch",
      { path: repository, remote: branch.remote, name: branch.name },
      nothingDto
    )
    if (outcome.ok) {
      return succeed(branch)
    }
    return fail(
      outcome.error.kind === "protected-branch"
        ? { kind: "protected-branch" }
        : pushFailureOf(outcome.error)
    )
  }

  async forcePush(
    repository: RepositoryPath,
    { name, expected }: ForcePushRequest
  ): Promise<Result<Pushed, ForcePushFailure>> {
    const outcome = await invokeCommand(
      "force_push_branch",
      { path: repository, name, expected },
      pushedDto
    )
    if (outcome.ok) {
      return succeed(toDomain(outcome.value, pushedFromDto))
    }
    return fail(
      outcome.error.kind === "protected-branch"
        ? { kind: "protected-branch" }
        : pushFailureOf(outcome.error)
    )
  }
}

/** A remote that could not be reached, or refused the login. */
function remoteFailureOf(failure: CommandFailure): RemoteFailure {
  switch (failure.kind) {
    case "auth-failed":
    case "network":
      return { kind: failure.kind, details: failure.details }
    default:
      throw gatewayErrorOf(failure)
  }
}

function pushFailureOf(failure: CommandFailure): PushFailure {
  switch (failure.kind) {
    case "rejected":
      return { kind: "rejected", details: failure.details }
    case "no-remote":
      return { kind: "no-remote" }
    default:
      return remoteFailureOf(failure)
  }
}

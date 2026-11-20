import type { CommitSha } from "@/modules/history"
import {
  parseRepositoryPath,
  type RepositoryPath,
} from "@/modules/repositories"
import { GatewayError } from "@/shared/application"
import { fail, succeed, type Result } from "@/shared/domain"
import {
  gatewayErrorOf,
  invokeCommand,
  type CommandFailure,
} from "@/shared/infrastructure/tauri-invoke"

import type { BranchOperations } from "../../application/ports/branch-operations"
import type { BranchName } from "../../domain/branch-name"
import type {
  CheckedOut,
  CheckoutFailure,
  CheckoutTarget,
  CommitCheckoutFailure,
  CreateBranchFailure,
  CreateBranchRequest,
  DeleteBranchFailure,
  DeleteBranchRequest,
  RenameBranchFailure,
  RenameBranchRequest,
  ResetFailure,
  ResetRequest,
  SetUpstreamRequest,
} from "../../domain/operations"
import { toDomain } from "./answer"
import { checkedOutDto, commitIdDto, nothingDto } from "./dto"
import { checkedOutFromDto, commitShaFromDto } from "./mapper"

/** Changes the branches through src-tauri/src/commands.rs. */
export class TauriBranchOperations implements BranchOperations {
  async checkout(
    repository: RepositoryPath,
    target: CheckoutTarget
  ): Promise<Result<CheckedOut, CheckoutFailure>> {
    const outcome = await invokeCommand(
      "checkout_branch",
      { path: repository, target },
      checkedOutDto
    )
    return outcome.ok
      ? succeed(toDomain(outcome.value, checkedOutFromDto))
      : fail(checkoutFailureOf(outcome.error))
  }

  async checkoutCommit(
    repository: RepositoryPath,
    sha: CommitSha
  ): Promise<Result<CommitSha, CommitCheckoutFailure>> {
    const outcome = await invokeCommand(
      "checkout_commit",
      { path: repository, sha },
      commitIdDto
    )
    return outcome.ok
      ? succeed(toDomain(outcome.value, commitShaFromDto))
      : fail(commitCheckoutFailureOf(outcome.error))
  }

  async create(
    repository: RepositoryPath,
    { name, start, checkout }: CreateBranchRequest
  ): Promise<Result<BranchName, CreateBranchFailure>> {
    const outcome = await invokeCommand(
      "create_branch",
      { path: repository, name, start, checkout },
      nothingDto
    )
    return outcome.ok ? succeed(name) : fail(createFailureOf(outcome.error))
  }

  async delete(
    repository: RepositoryPath,
    { name, force }: DeleteBranchRequest
  ): Promise<Result<BranchName, DeleteBranchFailure>> {
    const outcome = await invokeCommand(
      "delete_branch",
      { path: repository, name, force },
      nothingDto
    )
    return outcome.ok ? succeed(name) : fail(deleteFailureOf(outcome.error))
  }

  async rename(
    repository: RepositoryPath,
    { name, newName }: RenameBranchRequest
  ): Promise<Result<BranchName, RenameBranchFailure>> {
    const outcome = await invokeCommand(
      "rename_branch",
      { path: repository, name, newName },
      nothingDto
    )
    return outcome.ok ? succeed(newName) : fail(renameFailureOf(outcome.error))
  }

  async setUpstream(
    repository: RepositoryPath,
    { branch, upstream }: SetUpstreamRequest
  ): Promise<void> {
    const outcome = await invokeCommand(
      "set_upstream",
      { path: repository, name: branch, upstream },
      nothingDto
    )
    if (!outcome.ok) {
      throw gatewayErrorOf(outcome.error)
    }
  }

  async reset(
    repository: RepositoryPath,
    { branch, target, mode }: ResetRequest
  ): Promise<Result<CommitSha, ResetFailure>> {
    const outcome = await invokeCommand(
      "reset_branch",
      { path: repository, branch, sha: target, mode },
      commitIdDto
    )
    return outcome.ok
      ? succeed(toDomain(outcome.value, commitShaFromDto))
      : fail(resetFailureOf(outcome.error))
  }
}

/** The failures a checkout expects; any other one is a GatewayError. */
function checkoutFailureOf(failure: CommandFailure): CheckoutFailure {
  switch (failure.kind) {
    case "branch-exists":
      return { kind: failure.kind, details: failure.details }
    default:
      return commitCheckoutFailureOf(failure)
  }
}

/**
 * The failures a detached checkout expects, which a checkout of a branch
 * expects too; any other one is a GatewayError.
 */
function commitCheckoutFailureOf(
  failure: CommandFailure
): CommitCheckoutFailure {
  switch (failure.kind) {
    case "would-overwrite":
    case "unmerged-files":
      return { kind: failure.kind, details: failure.details }
    case "operation-in-progress":
      return {
        kind: failure.kind,
        operation: failure.operation ?? null,
        details: failure.details,
      }
    default:
      throw gatewayErrorOf(failure)
  }
}

function createFailureOf(failure: CommandFailure): CreateBranchFailure {
  switch (failure.kind) {
    case "invalid-branch-name":
      return { kind: "invalid-name", details: failure.details }
    case "branch-exists":
    case "would-overwrite":
      return { kind: failure.kind, details: failure.details }
    case "not-found":
      return { kind: "start-not-found", details: failure.details }
    default:
      throw gatewayErrorOf(failure)
  }
}

function deleteFailureOf(failure: CommandFailure): DeleteBranchFailure {
  switch (failure.kind) {
    case "not-fully-merged":
      return { kind: failure.kind, details: failure.details }
    case "current-branch":
      return { kind: failure.kind }
    case "checked-out-elsewhere":
      return {
        kind: failure.kind,
        worktree: holdingWorktreeOf(failure.worktree),
        details: failure.details,
      }
    default:
      throw gatewayErrorOf(failure)
  }
}

/** The work tree Rust named, or null when git refused before it could. */
function holdingWorktreeOf(text: string | undefined): RepositoryPath | null {
  if (text === undefined) {
    return null
  }
  const worktree = parseRepositoryPath(text)
  if (worktree === null) {
    throw new GatewayError("invalid-response", {
      cause: new Error(`Rust named a relative work tree: ${text}`),
    })
  }
  return worktree
}

function renameFailureOf(failure: CommandFailure): RenameBranchFailure {
  switch (failure.kind) {
    case "invalid-branch-name":
      return { kind: "invalid-name", details: failure.details }
    case "branch-exists":
      return { kind: failure.kind, details: failure.details }
    default:
      throw gatewayErrorOf(failure)
  }
}

function resetFailureOf(failure: CommandFailure): ResetFailure {
  switch (failure.kind) {
    case "head-moved":
    case "operation-in-progress":
    case "unmerged-files":
      return { kind: failure.kind, details: failure.details }
    default:
      throw gatewayErrorOf(failure)
  }
}

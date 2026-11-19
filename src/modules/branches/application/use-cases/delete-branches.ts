import type { RepositoryPath } from "@/modules/repositories"
import { GatewayError } from "@/shared/application"
import { fail, succeed, type Result } from "@/shared/domain"

import type { RemoteBranchRef } from "../../domain/branch"
import type { BranchName } from "../../domain/branch-name"
import type {
  DeleteBranchFailure,
  DeleteRemoteBranchFailure,
} from "../../domain/operations"
import type { BranchOperations } from "../ports/branch-operations"
import type { RemoteSync } from "../ports/remote-sync"

interface DeleteBranchesRequest {
  readonly name: BranchName
  /** As `DeleteBranchRequest.force`: only after a second confirmation. */
  readonly force: boolean
  /** The remote branch deleted once the local one is; null for none. */
  readonly remote: RemoteBranchRef | null
}

export interface DeletedBranches {
  readonly local: BranchName
  readonly remote: RemoteBranchRef | null
}

/** Why the remote branch was not deleted, the local one being gone. */
export type RemoteDeletionError =
  | DeleteRemoteBranchFailure
  /** A failure no deletion expects, as the GatewayError it rejected with. */
  | { readonly kind: "unexpected"; readonly error: GatewayError }

export type DeleteBranchesFailure =
  /** The local branch was not deleted, so neither was the remote one. */
  | { readonly kind: "local"; readonly error: DeleteBranchFailure }
  /** The local branch was deleted; the remote one is still there. */
  | {
      readonly kind: "remote"
      readonly local: BranchName
      readonly remote: RemoteBranchRef
      readonly error: RemoteDeletionError
    }

/**
 * Deletes a local branch, then its remote branch when one is asked for.
 * The local one goes first: if git refuses it (not merged, checked out),
 * nothing has changed and the person can decide again. Once it is gone, a
 * failure of the remote deletion, expected or not, is answered as a value,
 * so the person learns that the local branch went and the remote one did
 * not, rather than a bare error that would hide the half done.
 */
export async function deleteBranches(
  ports: {
    readonly operations: BranchOperations
    readonly remotes: RemoteSync
  },
  repository: RepositoryPath,
  { name, force, remote }: DeleteBranchesRequest
): Promise<Result<DeletedBranches, DeleteBranchesFailure>> {
  const local = await ports.operations.delete(repository, { name, force })
  if (!local.ok) {
    return fail({ kind: "local", error: local.error })
  }
  if (remote === null) {
    return succeed({ local: local.value, remote: null })
  }
  const error = await remoteDeletionError(ports.remotes, repository, remote)
  return error === null
    ? succeed({ local: local.value, remote })
    : fail({ kind: "remote", local: local.value, remote, error })
}

/** Deletes the remote branch; null once done, else why it was not. */
async function remoteDeletionError(
  remotes: RemoteSync,
  repository: RepositoryPath,
  remote: RemoteBranchRef
): Promise<RemoteDeletionError | null> {
  try {
    const outcome = await remotes.deleteRemote(repository, remote)
    return outcome.ok ? null : outcome.error
  } catch (cause: unknown) {
    if (cause instanceof GatewayError) {
      return { kind: "unexpected", error: cause }
    }
    throw cause
  }
}

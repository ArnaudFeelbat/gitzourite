import type { ConflictKind } from "@/modules/working-copy"
import { assertNever } from "@/shared/domain"

/** What git can leave stopped in progress, to continue or abort. */
export type OngoingOperation =
  "merge" | "squash-merge" | "cherry-pick" | "rebase" | "revert"

/** A file an operation left unmerged. */
export interface Conflict {
  readonly path: string
  readonly kind: ConflictKind
}

/**
 * Whether an operation is stopped in progress, and the unmerged files.
 * Files may be unmerged with none in progress (a stash that conflicted):
 * they are shown, but there is nothing to continue or abort.
 */
export type OperationStatus =
  | { readonly kind: "idle"; readonly conflicts: readonly Conflict[] }
  | {
      readonly kind: "in-progress"
      readonly operation: OngoingOperation
      readonly conflicts: readonly Conflict[]
    }

/** Why Continue cannot run yet. */
export type ContinueBlocker = "no-operation" | "unmerged-files"

/** What stops the operation from being continued now, or null. */
export function continueBlocker(
  status: OperationStatus
): ContinueBlocker | null {
  switch (status.kind) {
    case "idle":
      return "no-operation"
    case "in-progress":
      return status.conflicts.length > 0 ? "unmerged-files" : null
    default:
      return assertNever(status)
  }
}

/** Whether there is an operation to abort. */
export function canAbort(status: OperationStatus): boolean {
  return status.kind === "in-progress"
}

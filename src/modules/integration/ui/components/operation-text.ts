import type { TFunction } from "i18next"

import { assertNever } from "@/shared/domain"

import {
  mergeSourceLabel,
  type MergeBlocker,
  type MergeSource,
} from "../../domain/merge"
import type { OngoingOperation, OperationStatus } from "../../domain/operation"

type Translate = TFunction<"integration">

/** The operation as developers name it: merge, cherry-pick, rebase. */
export function operationName(operation: OngoingOperation): string {
  switch (operation) {
    case "merge":
      return "merge"
    case "squash-merge":
      return "squash merge"
    case "cherry-pick":
      return "cherry-pick"
    case "rebase":
      return "rebase"
    case "revert":
      return "revert"
    default:
      return assertNever(operation)
  }
}

/** Why nothing new can start: the operation stopped in progress. */
export function operationInProgressText(
  operation: OngoingOperation,
  t: Translate
): string {
  return t("blocked.operationInProgress", {
    operation: operationName(operation),
  })
}

/** Why the source cannot be merged now, in the reader's words. */
export function blockerText(
  blocker: MergeBlocker,
  status: OperationStatus,
  source: MergeSource,
  t: Translate
): string {
  switch (blocker) {
    case "operation-in-progress":
      return status.kind === "in-progress"
        ? operationInProgressText(status.operation, t)
        : t("failure.operationInProgress")
    case "same-branch":
      return t("merge.sameBranch", { source: mergeSourceLabel(source) })
    default:
      return assertNever(blocker)
  }
}

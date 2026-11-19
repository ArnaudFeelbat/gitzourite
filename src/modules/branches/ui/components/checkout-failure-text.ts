import type { TFunction } from "i18next"

import { assertNever } from "@/shared/domain"

import type {
  CommitCheckoutFailure,
  StoppedOperation,
} from "../../domain/operations"

type Translate = TFunction<"branches">

/** The operation as developers name it: merge, cherry-pick, rebase. */
function operationName(operation: StoppedOperation): string {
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

/**
 * Why a checkout, of a branch or of a commit, was refused, naming the
 * operation to end first when git said which.
 */
export function checkoutFailureText(
  failure: CommitCheckoutFailure,
  t: Translate
): string {
  switch (failure.kind) {
    case "would-overwrite":
      return t("checkout.wouldOverwrite")
    case "operation-in-progress":
      return failure.operation === null
        ? t("checkout.unnamedOperationInProgress")
        : t("checkout.operationInProgress", {
            operation: operationName(failure.operation),
          })
    case "unmerged-files":
      return t("checkout.unmergedFiles")
    default:
      return assertNever(failure)
  }
}

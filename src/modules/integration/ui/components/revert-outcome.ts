import type { TFunction } from "i18next"
import { toast } from "sonner"

import { assertNever, type Result } from "@/shared/domain"

import type { IntegrationOutcome, RevertFailure } from "../../domain/outcome"
import { toastFailure } from "./outcome-toasts"

type Translate = TFunction<"integration">

/** How a revert's toast names it: the short sha, and where it landed. */
export interface RevertEnds {
  readonly sha: string
  readonly into: string
}

/** Says in a toast how the revert went. */
export function showRevertOutcome(
  outcome: Result<IntegrationOutcome, RevertFailure>,
  ends: RevertEnds,
  t: Translate
): void {
  if (!outcome.ok) {
    toastFailure(
      revertFailureText(outcome.error, ends, t),
      outcome.error.details
    )
    return
  }
  const { value } = outcome
  switch (value.kind) {
    case "done":
      toast.success(t("revert.outcome.done", { ...ends }))
      return
    case "up-to-date":
      // A revert always commits or stops; git never answers this for one.
      toast.info(t("revert.failure.nothingToCommit", { ...ends }))
      return
    case "conflicted":
      toast.warning(
        t("revert.outcome.conflicted", {
          ...ends,
          count: value.conflicts.length,
        })
      )
      return
    default:
      return assertNever(value)
  }
}

function revertFailureText(
  failure: RevertFailure,
  ends: RevertEnds,
  t: Translate
): string {
  switch (failure.kind) {
    case "would-overwrite":
      return t("revert.failure.wouldOverwrite")
    case "nothing-to-commit":
      return t("revert.failure.nothingToCommit", { ...ends })
    case "hook-failed":
      return t("failure.hookFailed")
    case "operation-in-progress":
      return t("failure.operationInProgress")
    case "unmerged-files":
      return t("failure.unmergedFiles")
    default:
      return assertNever(failure)
  }
}

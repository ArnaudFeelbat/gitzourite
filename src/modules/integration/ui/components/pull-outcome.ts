import type { TFunction } from "i18next"
import { toast } from "sonner"

import { assertNever, type Result } from "@/shared/domain"

import type { IntegrationOutcome, PullFailure } from "../../domain/outcome"
import { toastFailure } from "./outcome-toasts"

type Translate = TFunction<"integration">

/** How a pull's toast names its ends: `develop`, `origin/develop`. */
export interface PullEnds {
  readonly into: string
  readonly from: string
}

/** Says in a toast how the pull went. */
export function showPullOutcome(
  outcome: Result<IntegrationOutcome, PullFailure>,
  ends: PullEnds,
  t: Translate
): void {
  if (!outcome.ok) {
    toastFailure(pullFailureText(outcome.error, ends, t), outcome.error.details)
    return
  }
  const { value } = outcome
  switch (value.kind) {
    case "done":
      toast.success(t("pull.outcome.updated", { ...ends }))
      return
    case "up-to-date":
      toast.info(t("pull.outcome.upToDate", { ...ends }))
      return
    case "conflicted":
      toast.warning(
        t("pull.outcome.conflicted", {
          ...ends,
          count: value.conflicts.length,
        })
      )
      return
    default:
      return assertNever(value)
  }
}

function pullFailureText(
  failure: PullFailure,
  ends: PullEnds,
  t: Translate
): string {
  switch (failure.kind) {
    case "no-upstream":
      return t("pull.noUpstream", { branch: ends.into })
    case "not-fast-forward":
      return t("pull.failure.notFastForward", { ...ends })
    case "would-overwrite":
      return t("pull.failure.wouldOverwrite")
    case "auth-failed":
      return t("pull.failure.authFailed")
    case "network":
      return t("pull.failure.network")
    case "operation-in-progress":
      return t("failure.operationInProgress")
    case "unmerged-files":
      return t("failure.unmergedFiles")
    default:
      return assertNever(failure)
  }
}

import type { TFunction } from "i18next"
import { toast } from "sonner"

import { assertNever, type Result } from "@/shared/domain"

import type { IntegrationOutcome } from "../../domain/outcome"
import type { RebaseFailure } from "../../domain/rewriting"
import { toastFailure } from "./outcome-toasts"

type Translate = TFunction<"integration">

/** What a commit's menu rebases: drops it, or moves it below its parent. */
export type RebaseAction = "drop" | "move-down"

/** How a drop's or a move's sentences name it. */
export interface RebaseEnds {
  readonly sha: string
  readonly subject: string
  readonly branch: string
}

/** Why the commit could not be, or cannot be, dropped or moved. */
export function rebaseFailureText(
  failure: RebaseFailure,
  ends: RebaseEnds,
  t: Translate
): string {
  switch (failure.kind) {
    case "detached-head":
      return t("reword.refusal.detachedHead")
    case "not-on-branch":
      return t("rebase.refusal.notOnBranch", { ...ends })
    case "merge-in-range":
      return t("rebase.refusal.mergeInRange", { ...ends })
    case "operation-in-progress":
      return t("failure.operationInProgress")
    case "unmerged-files":
      return t("failure.unmergedFiles")
    case "head-moved":
      return t("reword.refusal.headMoved", { ...ends })
    case "identity-unknown":
      return t("reword.refusal.identityUnknown")
    case "dirty-working-tree":
      return t("rebase.refusal.dirtyWorkingTree")
    case "root-commit":
      return t("rebase.refusal.rootCommit", { ...ends })
    case "would-overwrite":
      return t("rebase.refusal.wouldOverwrite")
    default:
      return assertNever(failure)
  }
}

/** Says in a toast how the drop or the move went. */
export function showRebaseOutcome(
  outcome: Result<IntegrationOutcome, RebaseFailure>,
  action: RebaseAction,
  ends: RebaseEnds,
  t: Translate
): void {
  if (!outcome.ok) {
    toastFailure(
      rebaseFailureText(outcome.error, ends, t),
      outcome.error.details
    )
    return
  }
  const { value } = outcome
  switch (value.kind) {
    // A rebase always moves the branch or stops; git never answers
    // up-to-date for one, which would mean the same: done.
    case "done":
    case "up-to-date":
      toast.success(
        action === "drop"
          ? t("rebase.drop.done", { ...ends })
          : t("rebase.moveDown.done", { ...ends })
      )
      return
    case "conflicted": {
      const count = value.conflicts.length
      toast.warning(
        action === "drop"
          ? t("rebase.drop.conflicted", { ...ends, count })
          : t("rebase.moveDown.conflicted", { ...ends, count })
      )
      return
    }
    default:
      return assertNever(value)
  }
}

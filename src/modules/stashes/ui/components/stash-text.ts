import type { useTranslation } from "react-i18next"

import { assertNever } from "@/shared/domain"

import type {
  StashApplyFailure,
  StashDropFailure,
  StashOutcome,
  StashPushFailure,
} from "../../domain/stash"

type Translate = ReturnType<typeof useTranslation<"stashes">>["t"]

/** A message for a toast, and git's words for its details, if any. */
interface FailureText {
  readonly message: string
  readonly details: string | null
}

/** Why nothing was stashed. */
export function pushFailureText(
  failure: StashPushFailure,
  t: Translate
): FailureText {
  switch (failure.kind) {
    case "nothing-to-stash":
      return { message: t("failure.nothingToStash"), details: null }
    case "unmerged-files":
      return { message: t("failure.unmergedFiles"), details: failure.details }
    case "operation-in-progress":
      return {
        message: t("failure.operationInProgress"),
        details: failure.details,
      }
    default:
      return assertNever(failure)
  }
}

/** Why the stash at `place` was not applied, popped or dropped. */
export function stashFailureText(
  failure: StashApplyFailure | StashDropFailure,
  place: string,
  t: Translate
): FailureText {
  switch (failure.kind) {
    case "not-found":
      return { message: t("failure.notFound", { place }), details: null }
    case "would-overwrite":
      return {
        message: t("failure.wouldOverwrite", { place }),
        details: failure.details,
      }
    case "unmerged-files":
      return { message: t("failure.unmergedFiles"), details: failure.details }
    case "operation-in-progress":
      return {
        message: t("failure.operationInProgress"),
        details: failure.details,
      }
    default:
      return assertNever(failure)
  }
}

/** How an apply or a pop that git did not refuse went, for a toast. */
export function outcomeText(
  operation: "apply" | "pop",
  outcome: StashOutcome,
  place: string,
  t: Translate,
  language: string
): { readonly level: "success" | "warning"; readonly message: string } {
  switch (outcome.kind) {
    case "applied":
      return { level: "success", message: t(`done.${operation}`, { place }) }
    case "conflicted": {
      const count = outcome.conflicts.length
      return {
        level: "warning",
        message: t("done.conflicted", {
          place,
          count,
          formattedCount: new Intl.NumberFormat(language).format(count),
          files: new Intl.ListFormat(language).format(outcome.conflicts),
        }),
      }
    }
    default:
      return assertNever(outcome)
  }
}

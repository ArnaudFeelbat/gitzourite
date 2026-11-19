import type { TFunction } from "i18next"

import { assertNever } from "@/shared/domain"

import type { RewordFailure } from "../../domain/rewriting"

type Translate = TFunction<"integration">

/** How a reword's sentences name it: the short sha, and its branch. */
export interface RewordEnds {
  readonly sha: string
  readonly branch: string
}

/** Why the commit's message could not be, or cannot be, edited. */
export function rewordFailureText(
  failure: RewordFailure,
  ends: RewordEnds,
  t: Translate
): string {
  switch (failure.kind) {
    case "detached-head":
      return t("reword.refusal.detachedHead")
    case "not-on-branch":
      return t("reword.refusal.notOnBranch", { ...ends })
    case "merge-in-range":
      return t("reword.refusal.mergeInRange", { ...ends })
    case "operation-in-progress":
      return t("failure.operationInProgress")
    case "unmerged-files":
      return t("failure.unmergedFiles")
    case "head-moved":
      return t("reword.refusal.headMoved", { ...ends })
    case "identity-unknown":
      return t("reword.refusal.identityUnknown")
    default:
      return assertNever(failure)
  }
}

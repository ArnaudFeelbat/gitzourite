import type { TFunction } from "i18next"
import { toast } from "sonner"

import { assertNever } from "@/shared/domain"

import { remoteBranchLabel } from "../../domain/branch"
import type { CheckedOut, CheckoutTarget } from "../../domain/operations"
import { GitDetails } from "./git-details"
import { PullDivergedButton } from "./pull-diverged-button"

/**
 * Long enough to reach the toast's Pull: it offers what to do next, not
 * only news.
 */
const DIVERGED_TOAST_DURATION = 10_000

/** Says in a toast what a successful checkout of `target` did. */
export function showCheckedOut(
  { branch, created, update }: CheckedOut,
  target: CheckoutTarget,
  t: TFunction<"branches">
): void {
  if (target.kind === "local") {
    toast.success(t("checkout.done", { branch }))
    return
  }
  const upstream = remoteBranchLabel(target)
  switch (update.kind) {
    case "unchanged":
      toast.success(
        created
          ? t("checkout.created", { branch, upstream })
          : t("checkout.done", { branch })
      )
      return
    case "fast-forwarded":
      toast.success(
        t("checkout.fastForwarded", { branch, upstream, count: update.commits })
      )
      return
    case "diverged": {
      const id = `checkout-diverged:${branch}`
      toast.warning(
        t("checkout.diverged", {
          branch,
          upstream,
          ahead: update.ahead,
          behind: update.behind,
        }),
        {
          id,
          duration: DIVERGED_TOAST_DURATION,
          action: <PullDivergedButton branch={branch} toastId={id} />,
        }
      )
      return
    }
    case "fast-forward-refused":
      toast.warning(t("checkout.fastForwardRefused", { branch, upstream }), {
        ...(update.details === null
          ? {}
          : { description: <GitDetails details={update.details} /> }),
      })
      return
    default:
      assertNever(update)
  }
}

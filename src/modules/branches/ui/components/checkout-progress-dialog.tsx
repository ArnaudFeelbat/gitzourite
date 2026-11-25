import type { TFunction } from "i18next"
import { useState } from "react"
import { useTranslation } from "react-i18next"

import { shortSha, type CommitSha } from "@/modules/history"
import { assertNever } from "@/shared/domain"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/shared/ui/components/ui/dialog"
import { Spinner } from "@/shared/ui/components/ui/spinner"

import { remoteBranchLabel } from "../../domain/branch"
import type { CheckoutTarget } from "../../domain/operations"
import { useShownAfterDelay } from "../hooks/use-shown-after-delay"

/** What a checkout running moves HEAD to: a branch, or a commit detached. */
export type RunningCheckout =
  | { readonly kind: "branch"; readonly target: CheckoutTarget }
  | { readonly kind: "commit"; readonly sha: CommitSha }

/**
 * Most checkouts end before this: a dialog shown for them would only
 * flash. Past it, the checkout is long enough to need saying it runs.
 */
export const CHECKOUT_PROGRESS_DELAY_MS = 300

/**
 * Says a checkout runs, once it has run a moment, and blocks the window
 * meanwhile: a checkout cannot be cancelled, so the dialog has no close
 * button and neither Escape nor a click outside closes it. It closes when
 * the checkout ends, and focus goes back where it was.
 */
export function CheckoutProgressDialog({
  running,
}: {
  readonly running: RunningCheckout | null
}) {
  const { t } = useTranslation("branches")
  const shown = useShownAfterDelay(running !== null, CHECKOUT_PROGRESS_DELAY_MS)
  const title = running === null ? null : runningTitle(running, t)
  // Kept once the checkout ends, so the dialog fading out still names it.
  const [lastTitle, setLastTitle] = useState(title)
  if (title !== null && title !== lastTitle) {
    setLastTitle(title)
  }

  return (
    // Controlled and with no onOpenChange: no request to close is heard.
    <Dialog open={shown} disablePointerDismissal>
      <DialogContent showCloseButton={false} aria-busy="true">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Spinner aria-hidden />
            {lastTitle}
          </DialogTitle>
          <DialogDescription>{t("checkout.runningHint")}</DialogDescription>
        </DialogHeader>
      </DialogContent>
    </Dialog>
  )
}

/** The dialog's title: what is checked out, and from where. */
function runningTitle(
  running: RunningCheckout,
  t: TFunction<"branches">
): string {
  switch (running.kind) {
    case "commit":
      return t("checkout.runningCommit", { sha: shortSha(running.sha) })
    case "branch": {
      const { target } = running
      // A remote branch is checked out through the local branch of the
      // same name tracking it, made if there is none: both are named.
      return target.kind === "local"
        ? t("checkout.running", { branch: target.name })
        : t("checkout.runningRemote", {
            branch: target.name,
            upstream: remoteBranchLabel(target),
          })
    }
    default:
      return assertNever(running)
  }
}

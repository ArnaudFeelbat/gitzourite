import { CircleAlertIcon } from "lucide-react"
import type { RefObject } from "react"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"

import {
  Alert,
  AlertDescription,
  AlertTitle,
} from "@/shared/ui/components/ui/alert"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/shared/ui/components/ui/alert-dialog"
import { Spinner } from "@/shared/ui/components/ui/spinner"

import { useGitHubErrorText } from "../hooks/github-error-text"
import { useForgetGitHubToken } from "../hooks/use-github-account"
import { GatewayDetails } from "./gateway-details"

interface ForgetTokenDialogProps {
  readonly open: boolean
  /** Where the keyboard goes back to on close; null: where it was. */
  readonly opener: HTMLElement | null
  /**
   * Where it goes when the opener is gone: signing in or out replaces the
   * section's buttons, and the keyboard would be left on the page.
   */
  readonly fallback: RefObject<HTMLElement | null>
  readonly onClose: () => void
}

/**
 * Confirms forgetting the token saved in the Keychain, naming it. A
 * failure stays in the dialog, whose confirm button tries again; while the
 * Keychain works, it can be neither sent again nor closed.
 */
export function ForgetTokenDialog({
  open,
  opener,
  fallback,
  onClose,
}: ForgetTokenDialogProps) {
  const { t } = useTranslation("pullRequests")
  const gitHubErrorText = useGitHubErrorText()
  const forget = useForgetGitHubToken()

  const close = () => {
    if (forget.isPending) {
      return
    }
    forget.reset()
    onClose()
  }

  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          close()
        }
      }}
    >
      <AlertDialogContent
        finalFocus={() =>
          opener?.isConnected === true ? opener : (fallback.current ?? true)
        }
      >
        <AlertDialogHeader>
          <AlertDialogTitle>{t("forgetDialog.title")}</AlertDialogTitle>
          <AlertDialogDescription>
            {t("forgetDialog.description")}
          </AlertDialogDescription>
        </AlertDialogHeader>
        {forget.error !== null && (
          <Alert variant="destructive">
            <CircleAlertIcon />
            <AlertTitle className="whitespace-normal">
              {t("forgetDialog.failed")}
            </AlertTitle>
            <AlertDescription className="flex flex-col items-start gap-2">
              <p>{gitHubErrorText(forget.error.kind)}</p>
              {forget.error.details !== null && (
                <GatewayDetails details={forget.error.details} />
              )}
            </AlertDescription>
          </Alert>
        )}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={forget.isPending}>
            {t("forgetDialog.cancel")}
          </AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={forget.isPending}
            // Keeps the keyboard in the dialog while the Keychain works.
            focusableWhenDisabled
            onClick={() => {
              if (forget.isPending) {
                return
              }
              forget.mutate(undefined, {
                onSuccess: () => {
                  close()
                  toast.success(t("forgetDialog.done"))
                },
              })
            }}
          >
            {forget.isPending && <Spinner aria-hidden />}
            {forget.isPending
              ? t("forgetDialog.submitting")
              : forget.error === null
                ? t("forgetDialog.confirm")
                : t("forgetDialog.retry")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

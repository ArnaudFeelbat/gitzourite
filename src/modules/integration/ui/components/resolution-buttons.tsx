import { CheckIcon, OctagonXIcon } from "lucide-react"
import { useTranslation } from "react-i18next"

import { Button } from "@/shared/ui/components/ui/button"
import { Spinner } from "@/shared/ui/components/ui/spinner"

import { continueBlocker, type OperationStatus } from "../../domain/operation"
import { useIntegrationActions } from "../hooks/use-integration-actions"

/** An operation stopped in progress. */
type InProgress = Extract<OperationStatus, { readonly kind: "in-progress" }>

interface ResolutionButtonProps {
  readonly status: InProgress
  readonly size: "sm" | "xs"
}

/**
 * Continues the operation; disabled while files are unmerged or another
 * action on it runs, still focusable.
 */
export function ContinueButton({ status, size }: ResolutionButtonProps) {
  const { t } = useTranslation("integration")
  const actions = useIntegrationActions()
  const blocked = actions.resolving !== null || continueBlocker(status) !== null
  return (
    <Button
      size={size}
      disabled={blocked}
      focusableWhenDisabled
      onClick={() => {
        actions.continueOperation(status.operation)
      }}
    >
      {actions.resolving?.kind === "continue" ? (
        <Spinner aria-hidden />
      ) : (
        <CheckIcon />
      )}
      {t("resolve.continue")}
    </Button>
  )
}

/** Asks to confirm aborting the operation, which an AlertDialog does. */
export function AbortButton({ status, size }: ResolutionButtonProps) {
  const { t } = useTranslation("integration")
  const actions = useIntegrationActions()
  return (
    <Button
      variant="outline"
      size={size}
      disabled={actions.resolving !== null}
      focusableWhenDisabled
      onClick={() => {
        actions.startAbort(status.operation)
      }}
    >
      {actions.resolving?.kind === "abort" ? (
        <Spinner aria-hidden />
      ) : (
        <OctagonXIcon />
      )}
      {t("resolve.abort")}
    </Button>
  )
}

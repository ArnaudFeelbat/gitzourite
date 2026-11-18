import i18n from "i18next"
import { toast } from "sonner"

import type { GatewayError } from "@/shared/application"
import { gatewayErrorTextKey } from "@/shared/ui/lib/gateway-error-text"

import { GitDetails } from "./git-details"

/** An expected failure: what happened, and git's words folded beneath. */
export function toastFailure(message: string, details: string | null): void {
  toast.error(message, {
    ...(details === null
      ? {}
      : { description: <GitDetails details={details} /> }),
  })
}

/** A failure no operation expects, as the sentence its kind maps to. */
export function toastGatewayError(error: GatewayError): void {
  toastFailure(i18n.t(gatewayErrorTextKey(error.kind)), error.details)
}

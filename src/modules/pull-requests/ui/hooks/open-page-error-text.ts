import { useTranslation } from "react-i18next"

import type { GatewayErrorKind } from "@/shared/application"
import { assertNever } from "@/shared/domain"
import { gatewayErrorTextKey } from "@/shared/ui/lib/gateway-error-text"

type OpenPageErrorKey = "openPage.refused" | "openPage.noBrowser"

/**
 * The link's own sentence where the shared one would speak of git (a
 * failure) or say only that it was refused; null where the shared one fits.
 */
export function openPageErrorKey(
  kind: GatewayErrorKind
): OpenPageErrorKey | null {
  switch (kind) {
    case "rejected":
      return "openPage.refused"
    case "failed":
      return "openPage.noBrowser"
    case "unavailable":
    case "not-found":
    case "conflict":
    case "unauthorized":
    case "rate-limited":
    case "invalid-response":
    case "git-missing":
      return null
    default:
      return assertNever(kind)
  }
}

/** The sentence that says why a link did not open. */
export function useOpenPageErrorText(): (kind: GatewayErrorKind) => string {
  const { t } = useTranslation(["pullRequests", "common"])
  return (kind) => {
    const key = openPageErrorKey(kind)
    return key === null
      ? t(gatewayErrorTextKey(kind), { ns: "common" })
      : t(key)
  }
}

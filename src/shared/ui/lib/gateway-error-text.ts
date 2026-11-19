import type { ParseKeys } from "i18next"

import type { GatewayErrorKind } from "@/shared/application"
import { assertNever } from "@/shared/domain"

/**
 * The sentence for each way a port can fail. The UI never shows a raw message
 * or stack (CLAUDE.md, Errors).
 */
export function gatewayErrorTextKey(kind: GatewayErrorKind): ParseKeys {
  switch (kind) {
    case "unavailable":
      return "gatewayError.unavailable"
    case "not-found":
      return "gatewayError.notFound"
    case "conflict":
      return "gatewayError.conflict"
    case "rejected":
      return "gatewayError.rejected"
    case "unauthorized":
      return "gatewayError.unauthorized"
    case "rate-limited":
      return "gatewayError.rateLimited"
    case "invalid-response":
      return "gatewayError.invalidResponse"
    case "git-missing":
      return "gatewayError.gitMissing"
    case "failed":
      return "gatewayError.failed"
    default:
      return assertNever(kind)
  }
}

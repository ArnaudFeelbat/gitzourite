import { useTranslation } from "react-i18next"

import type { GatewayErrorKind } from "@/shared/application"
import { assertNever } from "@/shared/domain"
import { gatewayErrorTextKey } from "@/shared/ui/lib/gateway-error-text"

type GitHubErrorKey =
  | "gitHubError.unavailable"
  | "gitHubError.notFound"
  | "gitHubError.unauthorized"
  | "gitHubError.rateLimited"
  | "gitHubError.invalidResponse"

/**
 * GitHub's own sentence for a failure where the shared one would speak of
 * GitZourite or of git; null where the shared one fits (a token store or
 * `git remote` failing).
 */
export function gitHubErrorKey(kind: GatewayErrorKind): GitHubErrorKey | null {
  switch (kind) {
    case "unavailable":
      return "gitHubError.unavailable"
    case "not-found":
      return "gitHubError.notFound"
    case "unauthorized":
      return "gitHubError.unauthorized"
    case "rate-limited":
      return "gitHubError.rateLimited"
    case "invalid-response":
      return "gitHubError.invalidResponse"
    case "conflict":
    case "rejected":
    case "git-missing":
    case "failed":
      return null
    default:
      return assertNever(kind)
  }
}

/** The sentence that says why a GitHub read failed. */
export function useGitHubErrorText(): (kind: GatewayErrorKind) => string {
  const { t } = useTranslation(["pullRequests", "common"])
  return (kind) => {
    const key = gitHubErrorKey(kind)
    return key === null
      ? t(gatewayErrorTextKey(kind), { ns: "common" })
      : t(key)
  }
}

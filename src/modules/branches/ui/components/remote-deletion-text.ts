import i18n from "i18next"
import type { useTranslation } from "react-i18next"

import { assertNever } from "@/shared/domain"
import { gatewayErrorTextKey } from "@/shared/ui/lib/gateway-error-text"

import type { RemoteDeletionError } from "../../application/use-cases/delete-branches"
import { remoteBranchLabel, type RemoteBranchRef } from "../../domain/branch"

type Translate = ReturnType<typeof useTranslation<"branches">>["t"]

/** Why a remote branch was not deleted, and git's words for it, if any. */
export function remoteDeletionText(
  error: RemoteDeletionError,
  branch: RemoteBranchRef,
  t: Translate
): { readonly message: string; readonly details: string | null } {
  const remote = remoteBranchLabel(branch)
  switch (error.kind) {
    case "rejected":
      return {
        message: t("deleteRemote.rejected", { remote }),
        details: error.details,
      }
    case "no-remote":
      return {
        message: t("deleteRemote.noRemote", { name: branch.remote }),
        details: null,
      }
    case "protected-branch":
      return {
        message: t("deleteRemote.protected", { remote }),
        details: null,
      }
    case "auth-failed":
      return { message: t("remote.authFailed"), details: error.details }
    case "network":
      return { message: t("remote.network"), details: error.details }
    case "unexpected":
      return {
        message: i18n.t(gatewayErrorTextKey(error.error.kind)),
        details: error.error.details,
      }
    default:
      return assertNever(error)
  }
}

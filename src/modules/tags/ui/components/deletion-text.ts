import type { useTranslation } from "react-i18next"

import { assertNever } from "@/shared/domain"

import type { DeleteTagFailure, TagName } from "../../domain/tag"

type Translate = ReturnType<typeof useTranslation<"tags">>["t"]

/** Why a tag was not deleted, and git's words for it, if any. */
export function deletionFailureText(
  error: DeleteTagFailure,
  name: TagName,
  t: Translate
): { readonly message: string; readonly details: string | null } {
  switch (error.kind) {
    case "not-found":
      return { message: t("delete.failure.notFound", { name }), details: null }
    case "not-on-origin":
      return {
        message: t("delete.failure.notOnOrigin", { name }),
        details: null,
      }
    case "no-remote":
      return { message: t("delete.failure.noRemote"), details: null }
    case "rejected":
      return {
        message: t("delete.failure.rejected", { name }),
        details: error.details,
      }
    case "auth-failed":
      return { message: t("delete.failure.authFailed"), details: error.details }
    case "network":
      return { message: t("delete.failure.network"), details: error.details }
    default:
      return assertNever(error)
  }
}

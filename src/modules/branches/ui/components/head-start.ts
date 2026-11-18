import type { TFunction } from "i18next"

import { shortSha, type Head } from "@/modules/repositories"
import { assertNever } from "@/shared/domain"

import type { CreateStart } from "../hooks/use-branch-actions"

/** A new branch at HEAD, named as the dialog says it; none on no commit. */
export function headStart(
  head: Head,
  t: TFunction<["branches", "common"]>
): CreateStart | null {
  switch (head.kind) {
    case "branch":
      return {
        start: { kind: "head" },
        label: t("start.head", { name: head.name }),
      }
    case "detached":
      return {
        start: { kind: "head" },
        label: t("start.head", { name: shortSha(head.sha) }),
      }
    case "unborn":
      return null
    default:
      return assertNever(head)
  }
}

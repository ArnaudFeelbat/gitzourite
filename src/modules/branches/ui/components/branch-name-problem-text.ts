import type { useTranslation } from "react-i18next"

import { assertNever } from "@/shared/domain"

import type { BranchNameProblem } from "../../domain/branch-name"

type Translate = ReturnType<typeof useTranslation<"branches">>["t"]

/** Why the name typed is refused, in the reader's words. */
export function branchNameProblemText(
  problem: BranchNameProblem,
  t: Translate
): string {
  switch (problem.kind) {
    case "empty":
      return t("create.problem.empty")
    case "starts-with-dash":
      return t("create.problem.startsWithDash")
    case "whitespace":
      return t("create.problem.whitespace")
    case "forbidden-character":
      return t("create.problem.forbiddenCharacter", {
        character: problem.character,
      })
    case "double-dot":
      return t("create.problem.doubleDot")
    case "misplaced-slash":
      return t("create.problem.misplacedSlash")
    case "misplaced-dot":
      return t("create.problem.misplacedDot")
    case "lock-suffix":
      return t("create.problem.lockSuffix")
    case "at-brace":
      return t("create.problem.atBrace")
    case "reserved":
      return t("create.problem.reserved")
    default:
      return assertNever(problem)
  }
}

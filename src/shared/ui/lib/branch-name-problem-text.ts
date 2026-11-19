import type { useTranslation } from "react-i18next"

import { assertNever, type BranchNameProblem } from "@/shared/domain"

type Translate = ReturnType<typeof useTranslation<"common">>["t"]

/**
 * Why the branch name typed is refused, in the reader's words: the same
 * sentence in every dialog that names a branch.
 */
export function branchNameProblemText(
  problem: BranchNameProblem,
  t: Translate
): string {
  switch (problem.kind) {
    case "empty":
      return t("branchName.problem.empty")
    case "starts-with-dash":
      return t("branchName.problem.startsWithDash")
    case "whitespace":
      return t("branchName.problem.whitespace")
    case "forbidden-character":
      return t("branchName.problem.forbiddenCharacter", {
        character: problem.character,
      })
    case "double-dot":
      return t("branchName.problem.doubleDot")
    case "misplaced-slash":
      return t("branchName.problem.misplacedSlash")
    case "misplaced-dot":
      return t("branchName.problem.misplacedDot")
    case "lock-suffix":
      return t("branchName.problem.lockSuffix")
    case "at-brace":
      return t("branchName.problem.atBrace")
    case "reserved":
      return t("branchName.problem.reserved")
    default:
      return assertNever(problem)
  }
}

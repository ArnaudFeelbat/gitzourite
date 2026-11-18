import type { TFunction } from "i18next"

import { assertNever } from "@/shared/domain"

import type { PullMode } from "../../domain/pull"

type Translate = TFunction<"integration">

/** The command that pulls in `mode`, as the toolbar's menu and the palette name it. */
export function pullCommandLabel(mode: PullMode, t: Translate): string {
  switch (mode) {
    case "merge":
      return t("pull.command.merge")
    case "rebase":
      return t("pull.command.rebase")
    case "fast-forward":
      return t("pull.command.fastForward")
    default:
      return assertNever(mode)
  }
}

/** A pull mode as the dialog names it: Merge, Rebase. */
export function pullModeName(mode: PullMode, t: Translate): string {
  switch (mode) {
    case "merge":
      return t("pull.modes.merge")
    case "rebase":
      return t("pull.modes.rebase")
    case "fast-forward":
      return t("pull.modes.fastForward")
    default:
      return assertNever(mode)
  }
}

export function pullModeHint(mode: PullMode, t: Translate): string {
  switch (mode) {
    case "merge":
      return t("pull.modes.mergeHint")
    case "rebase":
      return t("pull.modes.rebaseHint")
    case "fast-forward":
      return t("pull.modes.fastForwardHint")
    default:
      return assertNever(mode)
  }
}

import { ArchiveRestoreIcon, PackageOpenIcon, Trash2Icon } from "lucide-react"
import type { useTranslation } from "react-i18next"

import type { MenuAction } from "@/shared/ui/lib/menu-action"

import type {
  StashActions,
  StashOperationKind,
  StashRequest,
} from "../hooks/use-stash-actions"

type Translate = ReturnType<typeof useTranslation<"stashes">>["t"]

/** A stash's entry, with the operation it runs, so a button can show it running. */
interface StashMenuAction extends MenuAction {
  readonly operation: Exclude<StashOperationKind, "push">
}

/**
 * A stash's Apply, Pop and Drop, the drop asking first; disabled while
 * another stash operation runs. Shared by the sidebar's menu, the graph's
 * and the detail panel's buttons.
 */
export function stashMenuEntries(
  request: StashRequest,
  actions: StashActions,
  t: Translate
): readonly StashMenuAction[] {
  const disabledReason = actions.running === null ? null : t("menu.running")
  const { sha } = request.stash
  return [
    {
      kind: "action",
      operation: "apply",
      id: `stashes:apply:${sha}`,
      label: t("menu.apply"),
      icon: PackageOpenIcon,
      disabledReason,
      run: () => {
        actions.apply(request)
      },
    },
    {
      kind: "action",
      operation: "pop",
      id: `stashes:pop:${sha}`,
      label: t("menu.pop"),
      icon: ArchiveRestoreIcon,
      disabledReason,
      run: () => {
        actions.pop(request)
      },
    },
    {
      kind: "action",
      operation: "drop",
      id: `stashes:drop:${sha}`,
      label: t("menu.drop"),
      icon: Trash2Icon,
      disabledReason,
      run: () => {
        actions.askDrop(request)
      },
    },
  ]
}

import { FolderOpenIcon, HistoryIcon, XIcon } from "lucide-react"
import { useTranslation } from "react-i18next"

import type { PaletteCommand, PaletteSection } from "@/shared/ui/module"

import {
  useCloseRepository,
  useOpenRepository,
  useWorkspace,
} from "./use-workspace"

/**
 * The palette's repository entries: open one, open each recent, and close
 * the tab shown. Cmd+O and Cmd+W run the first and the last.
 */
export function useRepositoryPalette(): PaletteSection {
  const { t } = useTranslation("repositories")
  const workspace = useWorkspace()
  const open = useOpenRepository()
  const close = useCloseRepository()

  // An open already running owns the picker: a second one would stack.
  const openIfIdle: typeof open.mutate = (...args) => {
    if (!open.isPending) {
      open.mutate(...args)
    }
  }

  const openCommand: PaletteCommand = {
    id: "repositories:open",
    label: t("actions.open"),
    icon: FolderOpenIcon,
    shortcut: "o",
    run: () => {
      openIfIdle({ kind: "pick" })
    },
  }
  const recents = (workspace.data?.recents ?? []).map(
    (recent): PaletteCommand => ({
      id: `repositories:recent:${recent.path}`,
      label: t("actions.openRecent", { name: recent.name }),
      icon: HistoryIcon,
      run: () => {
        openIfIdle({ kind: "recent", recent })
      },
    })
  )
  const activePath = workspace.data?.activePath ?? null
  const closeCommands: readonly PaletteCommand[] =
    activePath === null
      ? []
      : [
          {
            id: "repositories:close-tab",
            label: t("actions.closeTab"),
            icon: XIcon,
            shortcut: "w",
            run: () => {
              close(activePath)
            },
          },
        ]

  return {
    heading: t("palette.heading"),
    commands: [openCommand, ...recents, ...closeCommands],
  }
}

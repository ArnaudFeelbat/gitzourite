import { FolderMinusIcon, FolderOpenIcon, FolderXIcon } from "lucide-react"
import { useTranslation } from "react-i18next"

import { useOpenWorktree, useStartRemoveWorktree } from "@/modules/repositories"
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "@/shared/ui/components/ui/context-menu"

import type { WorktreeRow } from "./branch-tree-rows"

type WorktreeMenuProps = React.ComponentProps<typeof ContextMenuTrigger> & {
  readonly row: WorktreeRow
}

/**
 * A work tree's row, and the menu a right click (or Shift+F10) opens on
 * it: open it in a tab and, for a linked one, remove it (the confirmation
 * asks again to force when git refuses its changes) or force its removal
 * from the start. The main work tree is never removed.
 */
export function WorktreeMenu({ row, ...trigger }: WorktreeMenuProps) {
  const { t } = useTranslation("branches")
  const open = useOpenWorktree()
  const startRemove = useStartRemoveWorktree()
  const { path, branch, main, mainPath } = row.worktree
  const remove = (force: boolean) => {
    startRemove({
      repository: mainPath,
      worktree: path,
      branch,
      afterRemoval: null,
      force,
    })
  }

  return (
    <ContextMenu>
      <ContextMenuTrigger {...trigger} />
      <ContextMenuContent
        aria-label={t("worktreeMenu.label", { name: row.label })}
        className="min-w-52"
      >
        <ContextMenuItem
          onClick={() => {
            open(path)
          }}
        >
          <FolderOpenIcon />
          {t("worktreeMenu.open")}
        </ContextMenuItem>
        {!main && (
          <>
            <ContextMenuSeparator />
            <ContextMenuItem
              onClick={() => {
                remove(false)
              }}
            >
              <FolderMinusIcon />
              {t("worktreeMenu.remove")}
            </ContextMenuItem>
            <ContextMenuItem
              variant="destructive"
              onClick={() => {
                remove(true)
              }}
            >
              <FolderXIcon />
              {t("worktreeMenu.forceRemove")}
            </ContextMenuItem>
          </>
        )}
      </ContextMenuContent>
    </ContextMenu>
  )
}

import { GitBranchIcon } from "lucide-react"
import { useTranslation } from "react-i18next"

import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger,
} from "@/shared/ui/components/ui/context-menu"

import { remoteBranchLabel } from "../../domain/branch"
import { useBranchActions } from "../hooks/use-branch-actions"
import type { BranchRow } from "./branch-tree-rows"
import { checkoutTargetOf } from "./checkout-target"

type BranchMenuProps = React.ComponentProps<typeof ContextMenuTrigger> & {
  readonly row: BranchRow
}

/**
 * A branch's row, and the menu a right click (or Shift+F10) opens on it:
 * what can be done with that branch.
 */
export function BranchMenu({ row, ...trigger }: BranchMenuProps) {
  const { t } = useTranslation("branches")
  const actions = useBranchActions()
  const current = row.kind === "local" && row.branch.isHead

  return (
    <ContextMenu>
      <ContextMenuTrigger {...trigger} />
      <ContextMenuContent
        aria-label={t("menu.label", {
          name:
            row.kind === "local"
              ? row.branch.name
              : remoteBranchLabel(row.branch),
        })}
      >
        <ContextMenuItem
          disabled={current || actions.checkingOut}
          onClick={() => {
            actions.checkout(checkoutTargetOf(row))
          }}
        >
          <GitBranchIcon />
          {t("menu.checkout")}
        </ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  )
}

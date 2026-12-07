import { useTranslation } from "react-i18next"

import { ContextMenuActions } from "@/shared/ui/components/context-menu-actions"
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuTrigger,
} from "@/shared/ui/components/ui/context-menu"

import { stashPlace } from "../../domain/stash"
import { useStashActions, type StashRequest } from "../hooks/use-stash-actions"
import { stashMenuEntries } from "./stash-menu-entries"

type StashMenuProps = React.ComponentProps<typeof ContextMenuTrigger> & {
  readonly request: StashRequest
}

/**
 * A stash's row, and the menu a right click (or Shift+F10) opens on it:
 * apply, pop or drop it.
 */
export function StashMenu({ request, ...trigger }: StashMenuProps) {
  const { t } = useTranslation("stashes")
  const actions = useStashActions()
  return (
    <ContextMenu>
      <ContextMenuTrigger {...trigger} />
      <ContextMenuContent
        aria-label={t("menu.label", { place: stashPlace(request.stash) })}
        className="min-w-52"
      >
        <ContextMenuActions
          actions={stashMenuEntries(request, actions, t)}
          separated={false}
        />
      </ContextMenuContent>
    </ContextMenu>
  )
}

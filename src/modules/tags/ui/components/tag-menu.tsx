import { useTranslation } from "react-i18next"

import type { RepositoryPath } from "@/modules/repositories"
import { ContextMenuActions } from "@/shared/ui/components/context-menu-actions"
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuTrigger,
} from "@/shared/ui/components/ui/context-menu"

import type { TagName } from "../../domain/tag"
import { useTagActions } from "../hooks/use-tag-actions"
import { tagDeletionEntries } from "./tag-menu-entries"

type TagMenuProps = React.ComponentProps<typeof ContextMenuTrigger> & {
  readonly repository: RepositoryPath
  readonly name: TagName
}

/**
 * A tag's row, and the menu a right click (or Shift+F10) opens on it:
 * deleting it locally, on origin, or both.
 */
export function TagMenu({ repository, name, ...trigger }: TagMenuProps) {
  const { t } = useTranslation("tags")
  const actions = useTagActions()
  return (
    <ContextMenu>
      <ContextMenuTrigger {...trigger} />
      <ContextMenuContent
        aria-label={t("menu.label", { name })}
        className="min-w-52"
      >
        <ContextMenuActions
          actions={tagDeletionEntries(repository, name, actions, t)}
          separated={false}
        />
      </ContextMenuContent>
    </ContextMenu>
  )
}

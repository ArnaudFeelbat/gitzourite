import {
  CloudOffIcon,
  TagIcon,
  Trash2Icon,
  type LucideIcon,
} from "lucide-react"
import type { useTranslation } from "react-i18next"

import type { RepositoryPath } from "@/modules/repositories"
import type { MenuAction } from "@/shared/ui/lib/menu-action"

import type { TagName, TagPlace } from "../../domain/tag"
import type { TagActions } from "../hooks/use-tag-actions"

type Translate = ReturnType<typeof useTranslation<"tags">>["t"]

const PLACES: readonly {
  readonly place: TagPlace
  readonly label: "deleteLocal" | "deleteOrigin" | "deleteEverywhere"
  readonly icon: LucideIcon
}[] = [
  { place: "local", label: "deleteLocal", icon: TagIcon },
  { place: "origin", label: "deleteOrigin", icon: CloudOffIcon },
  { place: "everywhere", label: "deleteEverywhere", icon: Trash2Icon },
]

/**
 * A tag's three deletions, each opening its confirmation; disabled while
 * another runs.
 */
export function tagDeletionEntries(
  repository: RepositoryPath,
  name: TagName,
  actions: TagActions,
  t: Translate
): readonly MenuAction[] {
  return PLACES.map(({ place, label, icon }) => ({
    kind: "action",
    id: `tags:delete-${place}:${name}`,
    label: t(`menu.${label}`),
    icon,
    disabledReason: actions.deleting ? t("menu.deleting") : null,
    run: () => {
      actions.askDelete({ repository, deletion: { name, place } })
    },
  }))
}

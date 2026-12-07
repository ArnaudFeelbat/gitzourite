import { TagIcon } from "lucide-react"
import type { useTranslation } from "react-i18next"

import type { CommitMenuSubject } from "@/shared/ui/hooks/use-commit-menu-actions"
import type { MenuEntry, MenuGroup } from "@/shared/ui/lib/menu-action"

import { parseTagName, type TagName } from "../../domain/tag"

type Translate = ReturnType<typeof useTranslation<"tags">>["t"]

type CommitMenuCommit = CommitMenuSubject["commits"][number]

/**
 * What the commit's menu offers for the tags the graph labels it with:
 * `entriesOf` each. One tag's entries are listed in the menu itself, under
 * its name; several tags each get a submenu named after them, so the menu
 * stays short. Null when no tag points at the commit.
 */
export function commitTagEntries(
  commit: CommitMenuCommit,
  entriesOf: (name: TagName) => readonly MenuEntry[],
  t: Translate
): MenuGroup | null {
  const names = commit.tags.flatMap((text) => {
    const name = parseTagName(text)
    return name === null ? [] : [name]
  })
  const [only] = names
  if (only === undefined) {
    return null
  }
  if (names.length === 1) {
    return {
      kind: "group",
      id: "tags:commit-tag",
      label: t("menu.label", { name: only }),
      entries: entriesOf(only),
    }
  }
  return {
    kind: "group",
    id: "tags:commit-tags",
    label: null,
    entries: names.map((name) => ({
      kind: "submenu",
      id: `tags:commit-tag:${name}`,
      label: t("menu.label", { name }),
      icon: TagIcon,
      disabledReason: null,
      entries: entriesOf(name),
    })),
  }
}

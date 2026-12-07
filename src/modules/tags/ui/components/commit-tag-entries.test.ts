import i18n from "i18next"
import { TagIcon } from "lucide-react"
import { describe, expect, it } from "vitest"

import type { CommitMenuSubject } from "@/shared/ui/hooks/use-commit-menu-actions"
import type { MenuEntry } from "@/shared/ui/lib/menu-action"

import type { TagName } from "../../domain/tag"
import { commitTagEntries } from "./commit-tag-entries"

const t = i18n.getFixedT("fr", "tags")

function commitWith(
  tags: readonly string[]
): CommitMenuSubject["commits"][number] {
  return {
    sha: "a".repeat(40),
    subject: "Release",
    parents: [],
    committedAt: new Date(0),
    isHead: false,
    localBranches: [],
    remoteBranches: [],
    tags,
  }
}

function entriesOf(name: TagName): readonly MenuEntry[] {
  return [
    {
      kind: "action",
      id: `delete:${name}`,
      label: `Delete ${name}`,
      icon: TagIcon,
      disabledReason: null,
      run: () => undefined,
    },
  ]
}

describe("commitTagEntries", () => {
  it("offers nothing for a commit with no tag", () => {
    expect(commitTagEntries(commitWith([]), entriesOf, t)).toBeNull()
  })

  it("lists one tag's entries under its name", () => {
    expect(commitTagEntries(commitWith(["v1.0"]), entriesOf, t)).toMatchObject({
      kind: "group",
      id: "tags:commit-tag",
      label: "Tag v1.0",
      entries: [{ id: "delete:v1.0" }],
    })
  })

  it("gives each of several tags a submenu, leaving out a name git refuses", () => {
    const group = commitTagEntries(
      commitWith(["v1.0", "a..b", "v1.1"]),
      entriesOf,
      t
    )

    expect(group?.label).toBeNull()
    expect(
      group?.entries.map((entry) =>
        entry.kind === "submenu" ? [entry.label, entry.entries.length] : null
      )
    ).toEqual([
      ["Tag v1.0", 1],
      ["Tag v1.1", 1],
    ])
  })
})

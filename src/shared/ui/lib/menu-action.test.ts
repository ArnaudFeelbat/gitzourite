import { GitBranchIcon } from "lucide-react"
import { describe, expect, it } from "vitest"

import { groupsFirst, type MenuAction, type MenuGroup } from "./menu-action"

function action(id: string): MenuAction {
  return {
    kind: "action",
    id,
    label: id,
    icon: GitBranchIcon,
    disabledReason: null,
    run: () => undefined,
  }
}

function group(id: string): MenuGroup {
  return { kind: "group", id, label: id, entries: [action(`${id}-entry`)] }
}

describe("groupsFirst", () => {
  it("puts the groups before the rest, keeping each one's order", () => {
    const entries = [
      action("worktree"),
      group("feat/x"),
      action("create-branch"),
      group("feat/y"),
    ]

    expect(groupsFirst(entries).map(({ id }) => id)).toEqual([
      "feat/x",
      "feat/y",
      "worktree",
      "create-branch",
    ])
  })
})

import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { CherryIcon, UndoIcon } from "lucide-react"
import { describe, expect, it, vi } from "vitest"

import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuTrigger,
} from "@/shared/ui/components/ui/context-menu"

import type {
  MenuAction,
  MenuEntry,
  MenuGroup,
  MenuSubmenu,
} from "../lib/menu-action"
import { ContextMenuActions } from "./context-menu-actions"

function action(label: string, run = vi.fn()): MenuAction {
  return {
    kind: "action",
    id: `test:${label}`,
    label,
    icon: CherryIcon,
    disabledReason: null,
    run,
  }
}

function submenu(
  entries: readonly MenuEntry[],
  disabledReason: string | null = null
): MenuSubmenu {
  return {
    kind: "submenu",
    id: "test:modes",
    label: "Modes",
    icon: UndoIcon,
    disabledReason,
    entries,
  }
}

function group(
  id: string,
  label: string | null,
  entries: readonly MenuEntry[]
): MenuGroup {
  return { kind: "group", id: `test:${id}`, label, entries }
}

/** The menu's items and separators, in order, by name. */
function layoutOf(menu: HTMLElement): readonly string[] {
  return [...menu.querySelectorAll('[role="menuitem"], [role="separator"]')]
    .filter((node) => node.closest('[role="menu"]') === menu)
    .map((node) =>
      node.getAttribute("role") === "separator"
        ? "---"
        : (node.getAttribute("aria-label") ?? "")
    )
}

/** Opens a menu holding `entries` with a right click on its target. */
async function openMenu(entries: readonly MenuEntry[]): Promise<HTMLElement> {
  render(
    <ContextMenu>
      <ContextMenuTrigger>Target</ContextMenuTrigger>
      <ContextMenuContent aria-label="Menu">
        <ContextMenuActions actions={entries} separated={false} />
      </ContextMenuContent>
    </ContextMenu>
  )
  fireEvent.contextMenu(screen.getByText("Target"))
  return screen.findByRole("menu", { name: "Menu" })
}

describe("ContextMenuActions", () => {
  it("runs an action when chosen", async () => {
    const run = vi.fn()
    const menu = await openMenu([action("Pick", run)])

    await userEvent.click(within(menu).getByRole("menuitem", { name: "Pick" }))

    expect(run).toHaveBeenCalledOnce()
  })

  it("opens a submenu with the keyboard and runs the action chosen in it", async () => {
    const soft = vi.fn()
    const hard = vi.fn()
    const menu = await openMenu([
      action("Pick"),
      submenu([action("Soft", soft), action("Hard", hard)]),
    ])
    const trigger = within(menu).getByRole("menuitem", { name: "Modes" })
    expect(trigger).toHaveAttribute("aria-haspopup", "menu")

    trigger.focus()
    await userEvent.keyboard("{ArrowRight}")
    const modes = await screen.findByRole("menu", { name: "Modes" })
    await waitFor(() => {
      expect(
        within(modes).getByRole("menuitem", { name: "Soft" })
      ).toHaveFocus()
    })
    await userEvent.keyboard("{ArrowDown}{Enter}")

    expect(hard).toHaveBeenCalledOnce()
    expect(soft).not.toHaveBeenCalled()
  })

  it("keeps a disabled submenu closed, saying why", async () => {
    const run = vi.fn()
    const menu = await openMenu([
      submenu([action("Soft", run)], "Already there."),
    ])
    const trigger = within(menu).getByRole("menuitem", { name: "Modes" })

    expect(trigger).toHaveAttribute("aria-disabled", "true")
    expect(trigger).toHaveAccessibleDescription("Already there.")
    trigger.focus()
    await userEvent.keyboard("{ArrowRight}")
    await userEvent.click(trigger)

    expect(
      screen.queryByRole("menu", { name: "Modes" })
    ).not.toBeInTheDocument()
    expect(run).not.toHaveBeenCalled()
  })

  it("says why an action is disabled in a tooltip on hover, not beneath it", async () => {
    const run = vi.fn()
    const menu = await openMenu([
      { ...action("Checkout", run), disabledReason: "Already current." },
    ])
    const item = within(menu).getByRole("menuitem", { name: "Checkout" })
    const tooltip = () =>
      document.querySelector('[data-slot="tooltip-content"]')

    expect(item).toHaveAttribute("aria-disabled", "true")
    expect(item).toHaveAccessibleDescription("Already current.")
    expect(tooltip()).toBeNull()

    await userEvent.hover(item)

    await waitFor(() => {
      expect(tooltip()).toHaveTextContent("Already current.")
    })
    await userEvent.click(item)
    expect(run).not.toHaveBeenCalled()
  })

  it("sets a group apart with separators, under its heading", async () => {
    const menu = await openMenu([
      group("branch", "feat/x", [action("Push"), action("Rename")]),
      action("Pick"),
      group("empty", "Nothing", []),
      group("more", null, [action("Revert")]),
    ])

    expect(layoutOf(menu)).toEqual([
      "Push",
      "Rename",
      "---",
      "Pick",
      "---",
      "Revert",
    ])
    expect(
      within(within(menu).getByRole("group", { name: "feat/x" })).getAllByRole(
        "menuitem"
      )
    ).toHaveLength(2)
    expect(
      within(menu).queryByRole("group", { name: "Nothing" })
    ).not.toBeInTheDocument()
  })

  it("shows groups inside a submenu", async () => {
    const menu = await openMenu([
      submenu([group("first", null, [action("Soft")]), action("Hard")]),
    ])
    const trigger = within(menu).getByRole("menuitem", { name: "Modes" })

    trigger.focus()
    await userEvent.keyboard("{ArrowRight}")

    expect(
      layoutOf(await screen.findByRole("menu", { name: "Modes" }))
    ).toEqual(["Soft", "---", "Hard"])
  })
})

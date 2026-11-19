import type { LucideIcon } from "lucide-react"

/** What every entry of a contributed menu shows. */
interface MenuEntryBase {
  /** Unique within the menu, stable across renders. */
  readonly id: string
  readonly label: string
  readonly icon: LucideIcon
  /** Why it cannot be used now; null when it can. */
  readonly disabledReason: string | null
}

/** An entry that does something when chosen. */
export interface MenuAction extends MenuEntryBase {
  readonly kind: "action"
  readonly run: () => void
}

/**
 * An entry that opens a submenu: the ways of doing one thing (a reset's
 * modes), or what can be done with one thing (a branch of a commit).
 * Disabled, it opens nothing, whatever its entries say.
 */
export interface MenuSubmenu extends MenuEntryBase {
  readonly kind: "submenu"
  /** Never empty. */
  readonly entries: readonly MenuEntry[]
}

/**
 * Entries that belong together, set apart from their neighbours by
 * separators, under a heading when they act on something the rest of the
 * menu does not (a branch of a commit). A group with no entries shows
 * nothing.
 */
export interface MenuGroup {
  readonly kind: "group"
  /** Unique within the menu, stable across renders. */
  readonly id: string
  /** The heading, which names the group for a screen reader; null for none. */
  readonly label: string | null
  readonly entries: readonly MenuEntry[]
}

/**
 * An entry a module adds to another module's context menu. The menu shows
 * it after its own entries; a disabled entry stays listed, its reason
 * shown beneath its label, so the person learns why it does nothing now.
 */
export type MenuEntry = MenuAction | MenuSubmenu | MenuGroup

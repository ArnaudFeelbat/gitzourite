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
 * An entry that opens a submenu of actions: the ways of doing one thing
 * (a reset's modes). Disabled, it opens nothing, whatever its actions say.
 */
export interface MenuSubmenu extends MenuEntryBase {
  readonly kind: "submenu"
  /** Never empty. */
  readonly actions: readonly MenuAction[]
}

/**
 * An entry a module adds to another module's context menu. The menu shows
 * it after its own entries; a disabled entry stays listed, its reason
 * shown beneath its label, so the person learns why it does nothing now.
 */
export type MenuEntry = MenuAction | MenuSubmenu

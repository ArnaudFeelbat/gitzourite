import type { LucideIcon } from "lucide-react"

/**
 * An entry a module adds to another module's context menu. The menu shows
 * it after its own entries; a disabled entry stays listed, its reason
 * shown beneath its label, so the person learns why it does nothing now.
 */
export interface MenuAction {
  /** Unique within the menu, stable across renders. */
  readonly id: string
  readonly label: string
  readonly icon: LucideIcon
  /** Why it cannot run now; null when it can. */
  readonly disabledReason: string | null
  readonly run: () => void
}

import type { LucideIcon } from "lucide-react"
import type { ComponentType, ReactNode } from "react"
import type { RouteObject } from "react-router"

/**
 * A letter that, with Cmd (or Ctrl), runs a palette entry from anywhere in
 * the window.
 */
export type ShortcutLetter = "o" | "w"

/** An entry of the command palette, calling the same handler as its button. */
export interface PaletteCommand {
  /** Unique across the palette, stable across renders. */
  readonly id: string
  readonly label: string
  readonly icon: LucideIcon
  readonly shortcut?: ShortcutLetter
  readonly run: () => void
}

/** A module's block of palette entries, under its own heading. */
export interface PaletteSection {
  readonly heading: string
  readonly commands: readonly PaletteCommand[]
}

/**
 * What a module registers. The registry in app/modules.ts is one list that
 * the router and the palette read, so adding a module edits nothing shared.
 */
export interface GitZouriteModule {
  /** Screens of the centre panel, inside the shell. */
  readonly routes: readonly RouteObject[]
  /**
   * Wraps the whole shell: what the module's toolbar controls, screens and
   * palette entries share, such as a dialog any of them opens.
   */
  readonly Provider?: ComponentType<{ readonly children: ReactNode }>
  /**
   * The module's palette entries. A hook, so an entry can follow the
   * module's state and call the same handler as its button.
   */
  readonly usePaletteSection?: () => PaletteSection
  /**
   * What the toolbar's Refresh reads again of the module's data, for the
   * repository shown. A hook, so it can reach the module's state; the
   * shell runs every module's in turn and waits for all.
   */
  readonly useRefresh?: () => () => Promise<void>
}

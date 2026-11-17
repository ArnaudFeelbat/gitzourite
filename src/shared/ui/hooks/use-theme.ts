import { createContext, useContext } from "react"

// index.html reads the same values before the first paint, so that the stored
// theme is on <html> before React mounts. Keep the two in step.
export const THEME_VALUES = ["dark", "light", "system"] as const

export type Theme = (typeof THEME_VALUES)[number]
export type ResolvedTheme = "dark" | "light"

interface ThemeState {
  readonly theme: Theme
  /** The theme actually shown: `theme`, with "system" read from the OS. */
  readonly resolvedTheme: ResolvedTheme
  readonly setTheme: (theme: Theme) => void
}

export function isTheme(value: unknown): value is Theme {
  return THEME_VALUES.some((theme) => theme === value)
}

// Set by ThemeProvider; this file holds it so that the provider's module
// exports only a component, which Fast Refresh needs.
export const ThemeContext = createContext<ThemeState | undefined>(undefined)

export function useTheme(): ThemeState {
  const context = useContext(ThemeContext)
  if (context === undefined) {
    throw new Error("useTheme must be used within a ThemeProvider")
  }
  return context
}

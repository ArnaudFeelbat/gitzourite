import type { ResolvedTheme } from "@/shared/ui/hooks/use-theme"

import { installMatchMedia } from "./media-query"

const COLOR_SCHEME_QUERY = "(prefers-color-scheme: dark)"

/** The theme classes on <html>, which is what the stylesheet reads. */
export function htmlThemeClasses(): string[] {
  return [...document.documentElement.classList].filter(
    (name) => name === "dark" || name === "light"
  )
}

/**
 * Gives the OS a colour scheme a test can change. `restore` puts back the
 * setup's default, where no media query matches.
 */
export function stubSystemTheme(initial: ResolvedTheme): {
  change: (next: ResolvedTheme) => void
  restore: () => void
} {
  let current = initial
  const notify = installMatchMedia(
    (query) => query === COLOR_SCHEME_QUERY && current === "dark"
  )
  return {
    change: (next) => {
      current = next
      notify()
    },
    restore: () => {
      installMatchMedia(() => false)
    },
  }
}

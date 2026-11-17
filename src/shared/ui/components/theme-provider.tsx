import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react"

import {
  ThemeContext,
  type ResolvedTheme,
  type Theme,
} from "@/shared/ui/hooks/use-theme"
import {
  readStoredTheme,
  writeStoredTheme,
} from "@/shared/ui/lib/theme-storage"

const COLOR_SCHEME_QUERY = "(prefers-color-scheme: dark)"

interface ThemeProviderProps {
  readonly children: ReactNode
}

function getSystemTheme(): ResolvedTheme {
  return window.matchMedia(COLOR_SCHEME_QUERY).matches ? "dark" : "light"
}

function subscribeToSystemTheme(onChange: () => void): () => void {
  const mediaQuery = window.matchMedia(COLOR_SCHEME_QUERY)
  mediaQuery.addEventListener("change", onChange)
  return () => {
    mediaQuery.removeEventListener("change", onChange)
  }
}

// Without this, every coloured element would animate to the new theme at its
// own transition speed, and the switch would ripple across the screen.
function disableTransitionsTemporarily(): () => void {
  const style = document.createElement("style")
  style.appendChild(
    document.createTextNode(
      "*,*::before,*::after{-webkit-transition:none!important;transition:none!important}"
    )
  )
  document.head.appendChild(style)

  return () => {
    // Forces a style recalculation with transitions still off.
    window.getComputedStyle(document.body)
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        style.remove()
      })
    })
  }
}

function applyTheme(nextTheme: ResolvedTheme): void {
  const restoreTransitions = disableTransitionsTemporarily()
  const root = document.documentElement
  root.classList.remove("light", "dark")
  root.classList.add(nextTheme)
  restoreTransitions()
}

export function ThemeProvider({ children }: ThemeProviderProps) {
  const [theme, setThemeState] = useState<Theme>(readStoredTheme)

  const setTheme = useCallback((nextTheme: Theme) => {
    writeStoredTheme(nextTheme)
    setThemeState(nextTheme)
  }, [])

  // The OS preference is an external store: reading it during render keeps
  // `resolvedTheme` current for every consumer, with no listener to manage.
  const systemTheme = useSyncExternalStore(
    subscribeToSystemTheme,
    getSystemTheme
  )
  const resolvedTheme = theme === "system" ? systemTheme : theme

  // The class on <html> is outside React: an effect is how it stays in sync.
  useEffect(() => {
    applyTheme(resolvedTheme)
  }, [resolvedTheme])

  const value = useMemo(
    () => ({ theme, resolvedTheme, setTheme }),
    [theme, resolvedTheme, setTheme]
  )

  return <ThemeContext value={value}>{children}</ThemeContext>
}

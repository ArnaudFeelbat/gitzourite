import { isTheme, type Theme } from "@/shared/ui/hooks/use-theme"

// index.html reads the same key and default before the first paint, so that
// the stored theme is on <html> before React mounts. Keep the two in step.
export const THEME_STORAGE_KEY = "gitzourite.theme"
export const DEFAULT_THEME: Theme = "dark"

// The theme is a per-user display preference, not app data, so the webview's
// localStorage is enough. The webview throws a SecurityError on any storage
// access when site data is blocked, and `setItem` also throws when the quota
// is full: losing the preference must not blank the app.
export function readStoredTheme(): Theme {
  try {
    const stored = localStorage.getItem(THEME_STORAGE_KEY)
    return isTheme(stored) ? stored : DEFAULT_THEME
  } catch {
    return DEFAULT_THEME
  }
}

export function writeStoredTheme(theme: Theme): void {
  try {
    localStorage.setItem(THEME_STORAGE_KEY, theme)
  } catch {
    // The choice still holds in React state for this session; it just does
    // not survive a restart, which is all a blocked storage allows.
  }
}

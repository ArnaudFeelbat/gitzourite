import { act, render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, describe, expect, it, vi } from "vitest"

import { htmlThemeClasses, stubSystemTheme } from "@/test/system-theme"
import { useTheme, type Theme } from "@/shared/ui/hooks/use-theme"
import { THEME_STORAGE_KEY } from "@/shared/ui/lib/theme-storage"

import { Button } from "./ui/button"
import { ThemeProvider } from "./theme-provider"

// Harness: a button that picks a theme through the provider's API.
function Pick({ theme }: { readonly theme: Theme }) {
  const { setTheme } = useTheme()
  return (
    <Button
      onClick={() => {
        setTheme(theme)
      }}
    >
      {theme}
    </Button>
  )
}

let system: ReturnType<typeof stubSystemTheme> | undefined

afterEach(() => {
  system?.restore()
  system = undefined
  vi.restoreAllMocks()
})

describe("ThemeProvider", () => {
  it("opens dark when nothing is stored, even on a light system", () => {
    system = stubSystemTheme("light")

    render(<ThemeProvider>page</ThemeProvider>)

    expect(htmlThemeClasses()).toEqual(["dark"])
  })

  it("shows a stored light theme and keeps the choice across a restart", async () => {
    render(
      <ThemeProvider>
        <Pick theme="light" />
      </ThemeProvider>
    )

    await userEvent.click(screen.getByRole("button", { name: "light" }))

    expect(htmlThemeClasses()).toEqual(["light"])
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe("light")
  })

  it("opens dark when the stored value is not a theme", () => {
    localStorage.setItem(THEME_STORAGE_KEY, "purple")

    render(<ThemeProvider>page</ThemeProvider>)

    expect(htmlThemeClasses()).toEqual(["dark"])
  })

  it("follows the system when asked to, as it switches", () => {
    system = stubSystemTheme("light")
    localStorage.setItem(THEME_STORAGE_KEY, "system")
    render(<ThemeProvider>page</ThemeProvider>)
    expect(htmlThemeClasses()).toEqual(["light"])

    act(() => {
      system?.change("dark")
    })

    expect(htmlThemeClasses()).toEqual(["dark"])
  })

  it("still renders and switches theme when storage is blocked", async () => {
    const blocked = () => {
      throw new DOMException("The operation is insecure.", "SecurityError")
    }
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(blocked)
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(blocked)

    render(
      <ThemeProvider>
        <Pick theme="light" />
      </ThemeProvider>
    )
    expect(htmlThemeClasses()).toEqual(["dark"])

    await userEvent.click(screen.getByRole("button", { name: "light" }))

    expect(htmlThemeClasses()).toEqual(["light"])
  })

  it("refuses a theme reader outside the provider", () => {
    // React reports the render error before rethrowing it.
    vi.spyOn(console, "error").mockImplementation(() => undefined)

    expect(() => render(<Pick theme="dark" />)).toThrow(
      "useTheme must be used within a ThemeProvider"
    )
  })
})

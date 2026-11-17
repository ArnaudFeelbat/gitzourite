import { screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it } from "vitest"

import { renderApp } from "@/test/render-app"
import { htmlThemeClasses } from "@/test/system-theme"

async function openPalette(): Promise<void> {
  await screen.findByRole("toolbar", { name: "Actions du dépôt" })
  await userEvent.keyboard("{Control>}k{/Control}")
  await screen.findByRole("dialog", { name: "Palette de commandes" })
}

describe("CommandPalette", () => {
  it("opens on Cmd+K as well as Ctrl+K", async () => {
    renderApp()
    await screen.findByRole("toolbar", { name: "Actions du dépôt" })

    await userEvent.keyboard("{Meta>}k{/Meta}")

    expect(
      await screen.findByRole("dialog", { name: "Palette de commandes" })
    ).toBeInTheDocument()
  })

  it("switches to the light theme and closes", async () => {
    renderApp()
    expect(htmlThemeClasses()).toEqual(["dark"])
    await openPalette()

    await userEvent.click(screen.getByRole("option", { name: "Thème clair" }))

    expect(htmlThemeClasses()).toEqual(["light"])
    // The dialog plays its closing transition before it leaves the page.
    await waitFor(() => {
      expect(
        screen.queryByRole("dialog", { name: "Palette de commandes" })
      ).not.toBeInTheDocument()
    })
  })

  it("finds a command by typing, and runs it with Enter", async () => {
    renderApp()
    await openPalette()

    await userEvent.keyboard("clair{Enter}")

    expect(htmlThemeClasses()).toEqual(["light"])
  })

  it("switches the whole shell to English", async () => {
    renderApp()
    await openPalette()

    await userEvent.click(screen.getByRole("option", { name: "English" }))

    expect(
      await screen.findByRole("heading", { name: "No repository open" })
    ).toBeInTheDocument()
    expect(
      screen.getByRole("toolbar", { name: "Repository actions" })
    ).toBeInTheDocument()
    expect(document.documentElement.lang).toBe("en")
  })
})

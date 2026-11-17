import { screen, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it } from "vitest"

import { renderApp } from "@/test/render-app"

describe("AppLayout with no repository open", () => {
  it("says no repository is open, with its action disabled for now", async () => {
    renderApp()

    expect(
      await screen.findByRole("heading", { name: "Aucun dépôt ouvert" })
    ).toBeInTheDocument()
    expect(
      screen.getByRole("button", { name: "Ouvrir un dépôt" })
    ).toHaveAttribute("aria-disabled", "true")
  })

  it("keeps every repository action disabled, yet reachable by keyboard", async () => {
    renderApp()
    const toolbar = await screen.findByRole("toolbar", {
      name: "Actions du dépôt",
    })

    for (const name of [
      "Aucun dépôt",
      "Aucune branche",
      "Pull",
      "Push",
      "Branch",
      "Fetch",
      "Actualiser",
    ]) {
      const action = within(toolbar).getByRole("button", { name })
      expect(action).toHaveAttribute("aria-disabled", "true")
      expect(action).not.toHaveAttribute("disabled")
    }
  })

  it("explains in a tooltip why Pull does nothing yet", async () => {
    renderApp()

    await userEvent.hover(await screen.findByRole("button", { name: "Pull" }))

    expect(
      await screen.findByText("Ouvrez d’abord un dépôt.")
    ).toBeInTheDocument()
  })

  it("says the data is fictional when it runs on the mocks", async () => {
    renderApp()

    expect(await screen.findByText("Données fictives")).toBeInTheDocument()
  })

  it("keeps the shell around an address that matches no screen", async () => {
    renderApp("/nowhere")

    expect(
      await screen.findByRole("heading", { name: "Page introuvable" })
    ).toBeInTheDocument()
    expect(
      screen.getByRole("toolbar", { name: "Actions du dépôt" })
    ).toBeInTheDocument()
  })
})

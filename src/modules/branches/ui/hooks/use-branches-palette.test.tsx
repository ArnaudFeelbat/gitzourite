import { screen, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it } from "vitest"

import { MOCK_REPOSITORIES } from "@/modules/repositories/infrastructure/mock/mock-machine"
import { renderWithRepository } from "@/test/branches"

const { gitzourite } = MOCK_REPOSITORIES

async function openPalette(): Promise<HTMLElement> {
  renderWithRepository(gitzourite)
  await screen.findByRole("tree", { name: "Branches" })
  await userEvent.keyboard("{Meta>}k{/Meta}")
  return screen.findByRole("dialog", { name: "Palette de commandes" })
}

describe("useBranchesPalette", () => {
  it("offers to create, fetch, push and check out each other branch", async () => {
    const palette = await openPalette()

    for (const name of [
      "Créer une branche…",
      "Fetch",
      "Push develop",
      "Checkout main",
      "Checkout origin/feat/export-pdf",
    ]) {
      expect(within(palette).getByRole("option", { name })).toBeInTheDocument()
    }
    expect(
      within(palette).queryByRole("option", { name: "Checkout develop" })
    ).not.toBeInTheDocument()
  })

  it("checks a branch out from its entry", async () => {
    const palette = await openPalette()

    await userEvent.click(
      within(palette).getByRole("option", { name: "Checkout main" })
    )

    expect(
      await screen.findByText("main est maintenant la branche courante.")
    ).toBeInTheDocument()
  })
})

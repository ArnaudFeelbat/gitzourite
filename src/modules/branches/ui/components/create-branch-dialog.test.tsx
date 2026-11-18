import { screen, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it } from "vitest"

import { MOCK_REPOSITORIES } from "@/modules/repositories/infrastructure/mock/mock-machine"
import { renderWithRepository } from "@/test/branches"

const { gitzourite } = MOCK_REPOSITORIES

async function toolbar(): Promise<HTMLElement> {
  return screen.findByRole("toolbar", { name: "Actions du dépôt" })
}

async function openDialog(): Promise<HTMLElement> {
  renderWithRepository(gitzourite)
  // The toolbar's Branch waits for HEAD to be read.
  await within(await toolbar()).findByRole("button", { name: "develop" })
  await userEvent.click(
    within(await toolbar()).getByRole("button", { name: "Branch" })
  )
  return screen.findByRole("dialog", { name: "Créer une branche" })
}

describe("CreateBranchDialog", () => {
  it("names the start point, and says what git refuses as it is typed", async () => {
    const dialog = await openDialog()

    expect(dialog).toHaveTextContent(
      "La nouvelle branche part de HEAD (develop)."
    )
    await userEvent.keyboard("feat/a..b")

    expect(
      within(dialog).getByText("Le nom ne peut pas contenir « .. ».")
    ).toBeInTheDocument()
    expect(
      within(dialog).getByRole("textbox", { name: "Nom de la branche" })
    ).toHaveAttribute("aria-invalid", "true")
  })

  it("creates the branch and switches to it, every view following", async () => {
    await openDialog()

    await userEvent.keyboard("feat/nouvelle{Enter}")

    expect(
      await screen.findByText("Branche feat/nouvelle créée, et checkoutée.")
    ).toBeInTheDocument()
    expect(
      await within(await toolbar()).findByRole("button", {
        name: "feat/nouvelle",
      })
    ).toBeInTheDocument()
  })

  it("leaves HEAD where it is when asked not to switch", async () => {
    const dialog = await openDialog()
    await userEvent.keyboard("feat/plus-tard")

    await userEvent.click(
      within(dialog).getByRole("checkbox", {
        name: "Basculer sur la nouvelle branche",
      })
    )
    await userEvent.click(within(dialog).getByRole("button", { name: "Créer" }))

    expect(
      await screen.findByText("Branche feat/plus-tard créée.")
    ).toBeInTheDocument()
    expect(
      within(await toolbar()).getByRole("button", { name: "develop" })
    ).toBeInTheDocument()
  })

  it("says a branch already has the name, and stays open", async () => {
    const dialog = await openDialog()

    await userEvent.keyboard("main{Enter}")

    expect(
      await within(dialog).findByText("Une branche porte déjà ce nom.")
    ).toBeInTheDocument()
    expect(dialog).toBeInTheDocument()
  })
})

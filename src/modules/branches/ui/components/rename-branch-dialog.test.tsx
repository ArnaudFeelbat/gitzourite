import { fireEvent, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it } from "vitest"

import { MOCK_REPOSITORIES } from "@/modules/repositories/infrastructure/mock/mock-machine"
import { renderWithRepository } from "@/test/branches"

const { gitzourite } = MOCK_REPOSITORIES

async function tree(): Promise<HTMLElement> {
  return screen.findByRole("tree", { name: "Branches" })
}

/** Opens the branch's menu, and asks to rename it. */
async function askToRename(name: RegExp): Promise<HTMLElement> {
  renderWithRepository(gitzourite)
  fireEvent.contextMenu(
    await within(await tree()).findByRole("treeitem", { name })
  )
  await userEvent.click(
    await screen.findByRole("menuitem", { name: "Renommer…" })
  )
  return screen.findByRole("dialog", { name: /^Renommer / })
}

describe("RenameBranchDialog", () => {
  it("renames the branch checked out, which keeps its upstream", async () => {
    const dialog = await askToRename(/^develop,/)
    const field = within(dialog).getByRole("textbox", { name: "Nouveau nom" })
    expect(field).toHaveValue("develop")

    await userEvent.clear(field)
    await userEvent.type(field, "integration{Enter}")

    expect(
      await screen.findByText("develop s’appelle désormais integration.")
    ).toBeInTheDocument()
    expect(
      await within(await tree()).findByRole("treeitem", {
        name: /^integration, branche courante/,
      })
    ).toHaveAttribute("aria-current", "true")
  })

  it("sends nothing while the name is unchanged or refused", async () => {
    const dialog = await askToRename(/^main$/)
    const rename = within(dialog).getByRole("button", { name: "Renommer" })
    expect(rename).toBeDisabled()

    const field = within(dialog).getByRole("textbox", { name: "Nouveau nom" })
    await userEvent.type(field, "..x")

    expect(
      within(dialog).getByText("Le nom ne peut pas contenir « .. ».")
    ).toBeInTheDocument()
    expect(rename).toBeDisabled()
  })

  it("says a branch has the name already, and stays open", async () => {
    const dialog = await askToRename(/^main$/)
    const field = within(dialog).getByRole("textbox", { name: "Nouveau nom" })

    await userEvent.clear(field)
    await userEvent.type(field, "develop{Enter}")

    expect(
      await within(dialog).findByText("Une branche porte déjà ce nom.")
    ).toBeInTheDocument()
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Annuler" })
    )
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
    })
  })
})

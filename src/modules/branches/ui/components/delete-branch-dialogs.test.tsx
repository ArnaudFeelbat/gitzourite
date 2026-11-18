import { fireEvent, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it } from "vitest"

import { MOCK_REPOSITORIES } from "@/modules/repositories/infrastructure/mock/mock-machine"
import { renderWithRepository } from "@/test/branches"

const { gitzourite } = MOCK_REPOSITORIES

async function tree(): Promise<HTMLElement> {
  return screen.findByRole("tree", { name: "Branches" })
}

/** Opens the branch's menu, and asks to delete it. */
async function askToDelete(name: RegExp): Promise<void> {
  renderWithRepository(gitzourite)
  fireEvent.contextMenu(
    await within(await tree()).findByRole("treeitem", { name })
  )
  await userEvent.click(
    await screen.findByRole("menuitem", { name: "Supprimer…" })
  )
}

describe("DeleteBranchDialogs", () => {
  it("deletes a merged branch once confirmed", async () => {
    await askToDelete(/^fix\/onglets/)
    const confirm = await screen.findByRole("alertdialog", {
      name: "Supprimer la branche fix/onglets ?",
    })

    await userEvent.click(
      within(confirm).getByRole("button", { name: "Supprimer" })
    )

    expect(
      await screen.findByText("Branche fix/onglets supprimée.")
    ).toBeInTheDocument()
    await waitFor(async () => {
      expect(
        within(await tree()).queryByRole("treeitem", { name: /^fix\/onglets/ })
      ).not.toBeInTheDocument()
    })
  })

  it("asks again for an unmerged branch, and forces only then", async () => {
    await askToDelete(/^fix\/cherry-pick/)
    await userEvent.click(
      within(await screen.findByRole("alertdialog")).getByRole("button", {
        name: "Supprimer",
      })
    )

    const unmerged = await screen.findByRole("alertdialog", {
      name: "fix/cherry-pick n’est pas fusionnée",
    })
    await userEvent.click(
      within(unmerged).getByRole("button", { name: "Supprimer quand même" })
    )

    expect(
      await screen.findByText("Branche fix/cherry-pick supprimée.")
    ).toBeInTheDocument()
  })

  it("keeps an unmerged branch when asked to", async () => {
    await askToDelete(/^fix\/cherry-pick/)
    await userEvent.click(
      within(await screen.findByRole("alertdialog")).getByRole("button", {
        name: "Supprimer",
      })
    )

    await userEvent.click(
      within(
        await screen.findByRole("alertdialog", {
          name: "fix/cherry-pick n’est pas fusionnée",
        })
      ).getByRole("button", { name: "Garder la branche" })
    )

    await waitFor(() => {
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument()
    })
    expect(
      within(await tree()).getByRole("treeitem", { name: /^fix\/cherry-pick/ })
    ).toBeInTheDocument()
  })

  it("offers no deletion of the branch checked out", async () => {
    renderWithRepository(gitzourite)

    fireEvent.contextMenu(
      await within(await tree()).findByRole("treeitem", { name: /^develop,/ })
    )

    expect(
      await screen.findByRole("menuitem", { name: "Supprimer…" })
    ).toHaveAttribute("aria-disabled", "true")
  })
})

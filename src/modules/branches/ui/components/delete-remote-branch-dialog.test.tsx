import { fireEvent, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it } from "vitest"

import { MOCK_REPOSITORIES } from "@/modules/repositories/infrastructure/mock/mock-machine"
import { renderWithRepository } from "@/test/branches"
import { instantMocks } from "@/test/render-app"

const { gitzourite, lanterne } = MOCK_REPOSITORIES

async function tree(): Promise<HTMLElement> {
  return screen.findByRole("tree", { name: "Branches" })
}

async function openMenu(name: RegExp): Promise<HTMLElement> {
  fireEvent.contextMenu(
    await within(await tree()).findByRole("treeitem", { name })
  )
  return screen.findByRole("menu")
}

describe("DeleteRemoteBranchDialog", () => {
  it("deletes a branch on its remote once confirmed", async () => {
    const mocks = instantMocks()
    renderWithRepository(gitzourite, mocks)
    const menu = await openMenu(/^origin\/feat\/export-pdf$/)

    await userEvent.click(
      within(menu).getByRole("menuitem", {
        name: "Supprimer origin/feat/export-pdf…",
      })
    )
    const confirm = await screen.findByRole("alertdialog", {
      name: "Supprimer origin/feat/export-pdf ?",
    })
    await userEvent.click(
      within(confirm).getByRole("button", {
        name: "Supprimer du dépôt distant",
      })
    )

    expect(
      await screen.findByText(
        "origin/feat/export-pdf supprimée du dépôt distant."
      )
    ).toBeInTheDocument()
    await waitFor(async () => {
      expect(
        within(await tree()).queryByRole("treeitem", {
          name: /^origin\/feat\/export-pdf$/,
        })
      ).not.toBeInTheDocument()
    })
    expect(
      mocks.world
        .repository(gitzourite.path)
        .remoteServerBranch("origin", "feat/export-pdf")
    ).toBeUndefined()
  })

  it("never offers deleting main on the remote, and says why", async () => {
    renderWithRepository(gitzourite)
    const menu = await openMenu(/^origin\/main$/)

    const entry = within(menu).getByRole("menuitem", {
      name: "Supprimer origin/main…",
    })

    expect(entry).toHaveAttribute("aria-disabled", "true")
    expect(entry).toHaveAccessibleDescription(
      "origin/main n’est jamais supprimée depuis GitZourite : c’est la branche que tout le monde partage."
    )
  })

  it("says the remote could not be reached, with git's words", async () => {
    renderWithRepository(lanterne)
    const menu = await openMenu(/^origin\/feat\/export-pdf$/)
    await userEvent.click(
      within(menu).getByRole("menuitem", {
        name: "Supprimer origin/feat/export-pdf…",
      })
    )

    await userEvent.click(
      within(await screen.findByRole("alertdialog")).getByRole("button", {
        name: "Supprimer du dépôt distant",
      })
    )

    expect(
      await screen.findByText(
        "Le dépôt distant est injoignable. Vérifiez votre connexion."
      )
    ).toBeInTheDocument()
  })
})

import { fireEvent, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it } from "vitest"

import { MOCK_REPOSITORIES } from "@/modules/repositories/infrastructure/mock/mock-machine"
import { renderWithRepository } from "@/test/branches"
import { instantMocks } from "@/test/render-app"
import { renderWithTags } from "@/test/tags"

import { MockTagOperations } from "../../infrastructure/mock/mock-tag-operations"

const { gitzourite, lanterne } = MOCK_REPOSITORIES

async function row(name: string): Promise<HTMLElement> {
  const list = await screen.findByRole("listbox", { name: "Tags locaux" })
  return within(list).findByRole("option", { name })
}

/** Opens `name`'s menu in the sidebar and picks `entry`. */
async function pick(name: string, entry: string): Promise<void> {
  fireEvent.contextMenu(await row(name))
  const menu = await screen.findByRole("menu", { name: `Tag ${name}` })
  await userEvent.click(within(menu).getByRole("menuitem", { name: entry }))
}

async function confirm(title: string): Promise<void> {
  const dialog = await screen.findByRole("alertdialog", { name: title })
  await userEvent.click(
    within(dialog).getByRole("button", { name: "Supprimer" })
  )
}

describe("DeleteTagDialog", () => {
  it("deletes a tag locally once confirmed, leaving origin's", async () => {
    const mocks = instantMocks()
    renderWithRepository(gitzourite, mocks)

    await pick("v0.1.0", "Supprimer localement")
    expect(
      await screen.findByText(
        "Le tag est supprimé de ce dépôt seulement. S’il est encore sur origin, le prochain fetch le ramène."
      )
    ).toBeInTheDocument()
    await confirm("Supprimer le tag v0.1.0 localement ?")

    expect(
      await screen.findByText("Tag v0.1.0 supprimé localement.")
    ).toBeInTheDocument()
    await waitFor(async () => {
      expect(
        within(
          await screen.findByRole("listbox", { name: "Tags locaux" })
        ).queryByRole("option", { name: "v0.1.0" })
      ).not.toBeInTheDocument()
    })
    const repository = mocks.world.repository(gitzourite.path)
    expect(repository.remoteServerTag("origin", "v0.1.0")).toBeDefined()
    // Its row is gone: the graph takes the keyboard.
    await waitFor(() => {
      expect(
        screen.getByRole("listbox", { name: "Historique des commits" })
      ).toHaveFocus()
    })
  })

  it("deletes a tag on origin and locally", async () => {
    const mocks = instantMocks()
    renderWithRepository(gitzourite, mocks)

    await pick("v0.1.0", "Supprimer localement et sur origin")
    await confirm("Supprimer le tag v0.1.0 localement et sur origin ?")

    expect(
      await screen.findByText("Tag v0.1.0 supprimé localement et sur origin.")
    ).toBeInTheDocument()
    const repository = mocks.world.repository(gitzourite.path)
    expect(repository.tag("v0.1.0")).toBeUndefined()
    expect(repository.remoteServerTag("origin", "v0.1.0")).toBeUndefined()
  })

  it("says origin does not hold the tag, and deletes nothing", async () => {
    const mocks = instantMocks()
    renderWithRepository(gitzourite, mocks)

    await pick("essai-local", "Supprimer sur origin")
    await confirm("Supprimer le tag essai-local sur origin ?")

    expect(
      await screen.findByText(
        "origin n’a pas de tag essai-local : rien n’a été supprimé."
      )
    ).toBeInTheDocument()
    expect(
      mocks.world.repository(gitzourite.path).tag("essai-local")
    ).toBeDefined()
  })

  it("says origin could not be reached, with git's words folded", async () => {
    renderWithRepository(lanterne)

    await pick("v0.1.0", "Supprimer sur origin")
    await confirm("Supprimer le tag v0.1.0 sur origin ?")

    expect(
      await screen.findByText("Dépôt distant injoignable.")
    ).toBeInTheDocument()
    await userEvent.click(screen.getByRole("button", { name: "Détails" }))
    expect(
      await screen.findByText(/Could not resolve host: github.com/)
    ).toBeInTheDocument()
  })

  it("cannot be confirmed twice, nor closed, while git runs", async () => {
    const mocks = instantMocks()
    // A deletion that never ends, so its running state stays.
    const operations = new MockTagOperations(mocks.world, {
      sleep: () => new Promise(() => undefined),
    })
    renderWithTags(gitzourite, { operations }, mocks)
    await pick("v0.1.0", "Supprimer localement")
    const dialog = await screen.findByRole("alertdialog")
    const button = within(dialog).getByRole("button", { name: "Supprimer" })

    await userEvent.click(button)

    await waitFor(() => {
      expect(button).toBeDisabled()
    })
    expect(
      within(dialog).getByRole("button", { name: "Annuler" })
    ).toBeDisabled()
    await userEvent.keyboard("{Escape}")
    expect(screen.getByRole("alertdialog")).toBeInTheDocument()
  })
})

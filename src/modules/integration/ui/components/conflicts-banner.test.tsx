import { screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it } from "vitest"

import { MOCK_REPOSITORIES } from "@/modules/repositories/infrastructure/mock/mock-machine"
import { renderWithRepository } from "@/test/branches"
import { instantMocks } from "@/test/render-app"

const { gitzourite, lanterne } = MOCK_REPOSITORIES

/** The bar above the centre screen, once the status is read. */
async function banner(): Promise<HTMLElement> {
  return screen.findByRole("alert")
}

async function graph(): Promise<HTMLElement> {
  return screen.findByRole("listbox", { name: "Historique des commits" })
}

async function openPalette(): Promise<HTMLElement> {
  await graph()
  await userEvent.keyboard("{Control>}k{/Control}")
  return screen.findByRole("dialog")
}

describe("ConflictsBanner", () => {
  it("says which operation stopped, on how many files", async () => {
    renderWithRepository(lanterne)

    const bar = await banner()

    expect(bar).toHaveTextContent("Cherry-pick en cours")
    expect(bar).toHaveTextContent("3 fichiers en conflit")
    expect(
      within(bar).getByRole("button", { name: "Abandonner" })
    ).toBeEnabled()
  })

  it("keeps Continue disabled while files are unmerged, saying why", async () => {
    renderWithRepository(lanterne)

    const resume = within(await banner()).getByRole("button", {
      name: "Continuer",
    })
    await userEvent.hover(resume)

    expect(resume).toHaveAttribute("aria-disabled", "true")
    expect(
      await screen.findByText(
        "Marquez d’abord les 3 fichiers en conflit comme résolus."
      )
    ).toBeInTheDocument()
  })

  it("shows files left unmerged with no operation, with nothing to continue", async () => {
    const mocks = instantMocks()
    mocks.world
      .repository(gitzourite.path)
      .workTree.setConflicts([{ path: "package.json", kind: "both-added" }])
    renderWithRepository(gitzourite, mocks)

    const bar = await banner()

    expect(bar).toHaveTextContent("Fichiers non mergés")
    expect(bar).toHaveTextContent("1 fichier en conflit")
    expect(
      within(bar).queryByRole("button", { name: "Continuer" })
    ).not.toBeInTheDocument()
    expect(
      within(bar).getByRole("button", { name: "Voir les conflits" })
    ).toBeInTheDocument()
  })

  it("shows the conflicts in the work in progress's panel", async () => {
    renderWithRepository(lanterne)

    await userEvent.click(
      within(await banner()).getByRole("button", { name: "Voir les conflits" })
    )

    expect(
      await within(await graph()).findByRole("option", { name: /^\/\/ WIP/ })
    ).toHaveAttribute("aria-selected", "true")
    expect(
      await screen.findByRole("region", { name: "Résoudre les conflits" })
    ).toHaveTextContent("package.json")
  })

  it("aborts the cherry-pick once confirmed, naming what it discards", async () => {
    const mocks = instantMocks()
    const repository = mocks.world.repository(lanterne.path)
    const operation = repository.operation
    if (operation?.kind !== "cherry-pick") throw new Error("fixture")
    renderWithRepository(lanterne, mocks)

    await userEvent.click(
      within(await banner()).getByRole("button", { name: "Abandonner" })
    )
    const dialog = await screen.findByRole("alertdialog", {
      name: "Abandonner le cherry-pick ?",
    })
    expect(dialog).toHaveAccessibleDescription(
      "Les changements qu’il a apportés et vos résolutions de conflits sont perdus ; HEAD revient à son état d’avant le cherry-pick."
    )
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Abandonner le cherry-pick" })
    )

    expect(
      await screen.findByText("Le cherry-pick est abandonné.")
    ).toBeInTheDocument()
    await waitFor(() => {
      expect(screen.queryByRole("alert")).not.toBeInTheDocument()
    })
    expect(repository.operation).toBeNull()
    expect(repository.headSha).toBe(operation.originalHead)
  })

  it("hands the keyboard to the graph once aborted", async () => {
    renderWithRepository(lanterne)

    await userEvent.click(
      within(await banner()).getByRole("button", { name: "Abandonner" })
    )
    await userEvent.click(
      within(
        await screen.findByRole("alertdialog", {
          name: "Abandonner le cherry-pick ?",
        })
      ).getByRole("button", { name: "Abandonner le cherry-pick" })
    )

    await waitFor(() => {
      expect(screen.queryByRole("alert")).not.toBeInTheDocument()
    })
    await waitFor(async () => {
      expect(await graph()).toHaveFocus()
    })
  })

  it("keeps the cherry-pick when the abort is cancelled", async () => {
    renderWithRepository(lanterne)

    await userEvent.click(
      within(await banner()).getByRole("button", { name: "Abandonner" })
    )
    const dialog = await screen.findByRole("alertdialog")
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Annuler" })
    )

    await waitFor(() => {
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument()
    })
    expect(await banner()).toHaveTextContent("Cherry-pick en cours")
  })

  it("lists in the palette what applies to the operation in progress", async () => {
    renderWithRepository(lanterne)
    await banner()

    const palette = await openPalette()

    expect(
      await within(palette).findByRole("option", {
        name: "Abandonner le cherry-pick…",
      })
    ).toBeInTheDocument()
    expect(
      within(palette).getByRole("option", { name: "Voir les conflits" })
    ).toBeInTheDocument()
    // Files are still unmerged: there is nothing to continue yet.
    expect(
      within(palette).queryByRole("option", {
        name: "Continuer le cherry-pick",
      })
    ).not.toBeInTheDocument()
  })

  it("aborts from the palette through the same confirmation", async () => {
    renderWithRepository(lanterne)
    await banner()
    const palette = await openPalette()

    await userEvent.click(
      await within(palette).findByRole("option", {
        name: "Abandonner le cherry-pick…",
      })
    )

    expect(
      await screen.findByRole("alertdialog", {
        name: "Abandonner le cherry-pick ?",
      })
    ).toBeInTheDocument()
  })

  it("lists no conflict entry in the palette while all is merged", async () => {
    renderWithRepository(gitzourite)

    const palette = await openPalette()

    expect(
      await within(palette).findByRole("option", {
        name: "Merger une branche…",
      })
    ).toBeInTheDocument()
    expect(
      within(palette).queryByRole("option", { name: "Voir les conflits" })
    ).not.toBeInTheDocument()
  })
})

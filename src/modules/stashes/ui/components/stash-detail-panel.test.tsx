import { fireEvent, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"

import { MOCK_REPOSITORIES } from "@/modules/repositories/infrastructure/mock/mock-machine"
import { GatewayError } from "@/shared/application"
import { instantClock } from "@/shared/infrastructure/mock/mock-clock"
import { renderWithRepository } from "@/test/branches"
import { instantMocks } from "@/test/render-app"
import { renderWithStashes } from "@/test/stashes"

import { MockStashCatalog } from "../../infrastructure/mock/mock-stash-catalog"

const { gitzourite } = MOCK_REPOSITORIES

const FEATURE_ROW = /^Stash :\s*WIP on feat\/cherry-pick/

async function graph(): Promise<HTMLElement> {
  return screen.findByRole("listbox", { name: "Historique des commits" })
}

/** Selects the stash on the feature branch in the graph; returns its panel. */
async function openFeatureStash(): Promise<HTMLElement> {
  await userEvent.click(
    await within(await graph()).findByRole("option", { name: FEATURE_ROW })
  )
  return screen.findByRole("region", { name: "Stash" })
}

describe("StashDetailPanel", () => {
  it("shows the stash's message, place, base, date and files", async () => {
    renderWithRepository(gitzourite)

    const panel = await openFeatureStash()

    expect(
      within(panel).getByRole("heading", { name: /^WIP on feat\/cherry-pick/ })
    ).toBeInTheDocument()
    expect(panel).toHaveTextContent("stash@{1}")
    expect(
      within(panel).getByRole("button", {
        name: /^Sélectionner le commit de base [0-9a-f]{7}$/,
      })
    ).toBeInTheDocument()
    expect(within(panel).getByRole("time")).toBeInTheDocument()
    expect(
      await within(panel).findByRole("button", {
        name: "Voir le diff de notes/à reprendre.md",
      })
    ).toBeInTheDocument()
    expect(
      within(panel).getByRole("button", {
        name: "Voir le diff de src/app/app-layout.tsx",
      })
    ).toBeInTheDocument()
  })

  it("opens an untracked file's diff in place of the graph, and comes back with Escape", async () => {
    renderWithRepository(gitzourite)
    const panel = await openFeatureStash()

    await userEvent.click(
      await within(panel).findByRole("button", {
        name: "Voir le diff de notes/à reprendre.md",
      })
    )

    expect(
      await screen.findByRole("region", {
        name: "Diff de notes/à reprendre.md",
      })
    ).toBeInTheDocument()
    expect(
      screen.getByRole("button", {
        name: "Voir le diff de notes/à reprendre.md",
      })
    ).toHaveAttribute("aria-current", "true")

    fireEvent.keyDown(document.body, { key: "Escape" })

    expect(
      await within(await graph()).findByRole("option", {
        name: FEATURE_ROW,
        selected: true,
      })
    ).toBeInTheDocument()
  })

  it("selects the stash's base commit", async () => {
    renderWithRepository(gitzourite)
    const panel = await openFeatureStash()

    await userEvent.click(
      within(panel).getByRole("button", {
        name: /^Sélectionner le commit de base/,
      })
    )

    expect(
      await screen.findByRole("region", { name: "Détail du commit" })
    ).toBeInTheDocument()
  })

  it("drops the stash once confirmed, and selects its base in its place", async () => {
    renderWithRepository(gitzourite)
    const panel = await openFeatureStash()

    await userEvent.click(
      within(panel).getByRole("button", { name: "Supprimer…" })
    )
    await userEvent.click(
      within(
        await screen.findByRole("alertdialog", {
          name: "Supprimer stash@{1} ?",
        })
      ).getByRole("button", { name: "Supprimer" })
    )

    expect(await screen.findByText("stash@{1} supprimé.")).toBeInTheDocument()
    expect(
      await screen.findByRole("region", { name: "Détail du commit" })
    ).toBeInTheDocument()
    await waitFor(async () => {
      expect(
        within(await graph()).queryByRole("option", { name: FEATURE_ROW })
      ).not.toBeInTheDocument()
    })
  })

  it("opens the stash's menu on its row in the graph", async () => {
    renderWithRepository(gitzourite)

    fireEvent.contextMenu(
      await within(await graph()).findByRole("option", { name: FEATURE_ROW })
    )

    const menu = await screen.findByRole("menu", {
      name: "Actions sur stash@{1}",
    })
    expect(
      within(menu)
        .getAllByRole("menuitem")
        .map((item) => item.textContent)
    ).toEqual(["Appliquer", "Pop", "Supprimer…"])
  })

  it("says the files could not be read, and reads them again on Retry", async () => {
    const mocks = instantMocks()
    const catalog = new MockStashCatalog(mocks.world, instantClock)
    const files = vi
      .spyOn(catalog, "files")
      .mockRejectedValue(new GatewayError("failed"))
    renderWithStashes(gitzourite, { catalog }, mocks)
    const panel = await openFeatureStash()

    expect(
      await within(panel).findByText(
        "Les fichiers du stash n’ont pas pu être lus."
      )
    ).toBeInTheDocument()
    files.mockRestore()
    await userEvent.click(
      within(panel).getByRole("button", { name: "Réessayer" })
    )

    expect(
      await within(panel).findByRole("button", {
        name: "Voir le diff de notes/à reprendre.md",
      })
    ).toBeInTheDocument()
  })
})

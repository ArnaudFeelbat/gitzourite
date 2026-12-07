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

const ON_MAIN = "stash@{0} On main: essai d’un thème sombre"
const ON_FEATURE = /^stash@\{1\} WIP on feat\/cherry-pick: /

async function stashList(): Promise<HTMLElement> {
  return screen.findByRole("listbox", { name: "Stashes" })
}

async function graph(): Promise<HTMLElement> {
  return screen.findByRole("listbox", { name: "Historique des commits" })
}

describe("StashesSection", () => {
  it("lists the stashes newest first, each at its place, and how many", async () => {
    renderWithRepository(gitzourite)

    const rows = within(await stashList()).getAllByRole("option")

    expect(rows[0]).toHaveAccessibleName(ON_MAIN)
    expect(rows[1]).toHaveAccessibleName(ON_FEATURE)
    expect(
      within(screen.getByRole("heading", { name: /^Stashes/ })).getByRole(
        "button"
      )
    ).toHaveTextContent("2")
  })

  it("says a repository has no stash", async () => {
    const mocks = instantMocks()
    const catalog = new MockStashCatalog(mocks.world, instantClock)
    vi.spyOn(catalog, "list").mockResolvedValue([])
    renderWithStashes(gitzourite, { catalog }, mocks)

    expect(
      await screen.findByText("Aucun stash dans ce dépôt.")
    ).toBeInTheDocument()
  })

  it("says the stashes could not be read, and reads them again on Retry", async () => {
    const mocks = instantMocks()
    const catalog = new MockStashCatalog(mocks.world, instantClock)
    const list = vi
      .spyOn(catalog, "list")
      .mockRejectedValue(new GatewayError("failed"))
    renderWithStashes(gitzourite, { catalog }, mocks)

    const alert = await waitFor(() => {
      const found = screen
        .getAllByRole("alert")
        .find((candidate) =>
          candidate.textContent.includes("Les stashes n’ont pas pu être lus.")
        )
      if (found === undefined) throw new Error("no failure yet")
      return found
    })
    list.mockRestore()
    await userEvent.click(
      within(alert).getByRole("button", { name: "Réessayer" })
    )

    expect(await stashList()).toBeInTheDocument()
  })

  it("selects the stash in the graph, and shows it in the detail panel", async () => {
    renderWithRepository(gitzourite)

    await userEvent.click(
      within(await stashList()).getByRole("option", { name: ON_MAIN })
    )

    expect(
      await within(await graph()).findByRole("option", {
        name: /^Stash :\s*On main: essai d’un thème sombre/,
        selected: true,
      })
    ).toBeInTheDocument()
    expect(
      await screen.findByRole("region", { name: "Stash" })
    ).toHaveTextContent("stash@{0}")
  })

  it("drops a stash from its menu once confirmed, naming it", async () => {
    renderWithRepository(gitzourite)
    const row = within(await stashList()).getByRole("option", { name: ON_MAIN })

    // From the keyboard, as a right click would.
    row.focus()
    fireEvent.keyDown(row, { key: "F10", shiftKey: true })
    const menu = await screen.findByRole("menu", {
      name: "Actions sur stash@{0}",
    })
    await userEvent.click(
      within(menu).getByRole("menuitem", { name: "Supprimer…" })
    )
    const dialog = await screen.findByRole("alertdialog", {
      name: "Supprimer stash@{0} ?",
    })
    expect(dialog).toHaveTextContent("essai d’un thème sombre")
    expect(dialog).toHaveTextContent("irréversible")
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Supprimer" })
    )

    expect(await screen.findByText("stash@{0} supprimé.")).toBeInTheDocument()
    await waitFor(async () => {
      expect(
        within(await stashList())
          .getAllByRole("option")
          .map((each) => each.getAttribute("aria-label"))
      ).toEqual([
        expect.stringMatching(/^stash@\{0\} WIP on feat\/cherry-pick/),
      ])
    })
  })

  it("keeps the stash when the drop is cancelled", async () => {
    renderWithRepository(gitzourite)
    fireEvent.contextMenu(
      within(await stashList()).getByRole("option", { name: ON_MAIN })
    )
    await userEvent.click(
      await screen.findByRole("menuitem", { name: "Supprimer…" })
    )

    await userEvent.click(
      within(await screen.findByRole("alertdialog")).getByRole("button", {
        name: "Annuler",
      })
    )

    await waitFor(() => {
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument()
    })
    expect(within(await stashList()).getAllByRole("option")).toHaveLength(2)
  })
})

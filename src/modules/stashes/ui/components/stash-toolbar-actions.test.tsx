import { fireEvent, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"

import { MOCK_REPOSITORIES } from "@/modules/repositories/infrastructure/mock/mock-machine"
import { instantClock } from "@/shared/infrastructure/mock/mock-clock"
import { renderWithRepository } from "@/test/branches"
import { instantMocks } from "@/test/render-app"
import { renderWithStashes } from "@/test/stashes"

import { MockStashCatalog } from "../../infrastructure/mock/mock-stash-catalog"
import { MockStashOperations } from "../../infrastructure/mock/mock-stash-operations"

const { gitzourite, canopee } = MOCK_REPOSITORIES

async function toolbar(): Promise<HTMLElement> {
  return screen.findByRole("toolbar", { name: "Actions du dépôt" })
}

async function stashList(): Promise<HTMLElement> {
  return screen.findByRole("listbox", { name: "Stashes" })
}

async function graph(): Promise<HTMLElement> {
  return screen.findByRole("listbox", { name: "Historique des commits" })
}

/** The toolbar's button `name`, once the repository's state is read. */
async function button(name: string): Promise<HTMLElement> {
  await stashList()
  return within(await toolbar()).getByRole("button", { name })
}

/** Runs `name` from the menu of the sidebar's stash row `row`. */
async function fromMenu(row: RegExp, name: string): Promise<void> {
  fireEvent.contextMenu(
    within(await stashList()).getByRole("option", { name: row })
  )
  await userEvent.click(await screen.findByRole("menuitem", { name }))
}

describe("StashToolbarActions", () => {
  it("puts every change aside at once, untracked files included", async () => {
    renderWithRepository(canopee)
    await within(await graph()).findByRole("option", { name: /^\/\/ WIP/ })

    await userEvent.click(await button("Stash"))

    expect(
      await screen.findByText(
        "Modifications mises de côté dans un nouveau stash."
      )
    ).toBeInTheDocument()
    expect(
      await within(await stashList()).findByRole("option", {
        name: /^stash@\{0\} WIP on feat\/onglets: [0-9a-f]{7} /,
      })
    ).toBeInTheDocument()
    await waitFor(async () => {
      expect(
        within(await graph()).queryByRole("option", { name: /^\/\/ WIP/ })
      ).not.toBeInTheDocument()
    })
  })

  it("waits while there is nothing to stash, or no stash to pop", async () => {
    const mocks = instantMocks()
    const catalog = new MockStashCatalog(mocks.world, instantClock)
    vi.spyOn(catalog, "list").mockResolvedValue([])
    renderWithStashes(gitzourite, { catalog }, mocks)
    await screen.findByText("Aucun stash dans ce dépôt.")

    for (const name of ["Stash", "Pop"]) {
      expect(
        within(await toolbar()).getByRole("button", { name })
      ).toHaveAttribute("aria-disabled", "true")
    }
  })

  it("pops the newest stash; a conflict lands among the unmerged files", async () => {
    renderWithRepository(gitzourite)

    await userEvent.click(await button("Pop"))

    expect(
      await screen.findByText(
        "stash@{0} appliqué avec un conflit, dans package.json : résolvez-le dans votre éditeur. Le stash est gardé."
      )
    ).toBeInTheDocument()
    expect(await screen.findByText("Fichiers non mergés")).toBeInTheDocument()
    expect(within(await stashList()).getAllByRole("option")).toHaveLength(2)
  })

  it("pops a stash back from its menu and drops it", async () => {
    renderWithRepository(gitzourite)

    await fromMenu(/^stash@\{1\}/, "Pop")

    expect(
      await screen.findByText("stash@{1} appliqué puis supprimé.")
    ).toBeInTheDocument()
    await waitFor(async () => {
      expect(within(await stashList()).getAllByRole("option")).toHaveLength(1)
    })
    expect(
      await within(await graph()).findByRole("option", { name: /^\/\/ WIP/ })
    ).toBeInTheDocument()
  })

  it("applies a stash and keeps it", async () => {
    renderWithRepository(gitzourite)

    await fromMenu(/^stash@\{1\}/, "Appliquer")

    expect(
      await screen.findByText("stash@{1} appliqué ; le stash est gardé.")
    ).toBeInTheDocument()
    expect(within(await stashList()).getAllByRole("option")).toHaveLength(2)
  })

  it("refuses to overwrite local changes, with git's words in the details", async () => {
    renderWithRepository(canopee)

    await fromMenu(/^stash@\{1\}/, "Pop")

    const message = await screen.findByText(/^stash@\{1\} n’a pas été appliqué/)
    const toast = message.closest("li")
    if (toast === null) throw new Error("no toast")
    await userEvent.click(
      within(toast).getByRole("button", { name: "Détails" })
    )
    expect(toast).toHaveTextContent("src/app/app-layout.tsx")
    expect(within(await stashList()).getAllByRole("option")).toHaveLength(2)
  })

  it("shows the stash running, and cannot send it twice", async () => {
    const mocks = instantMocks()
    const operations = new MockStashOperations(mocks.world, instantClock)
    const push = vi
      .spyOn(operations, "push")
      .mockReturnValue(new Promise(() => undefined))
    renderWithStashes(canopee, { operations }, mocks)
    const stash = await button("Stash")
    await waitFor(() => {
      expect(stash).not.toHaveAttribute("aria-disabled", "true")
    })

    await userEvent.click(stash)
    await userEvent.click(stash)

    expect(stash).toHaveAttribute("aria-disabled", "true")
    expect(
      within(await toolbar()).getByRole("button", { name: "Pop" })
    ).toHaveAttribute("aria-disabled", "true")
    expect(push).toHaveBeenCalledOnce()
  })

  it("is reached from the palette, as the toolbar's Pop", async () => {
    renderWithRepository(gitzourite)
    await stashList()

    await userEvent.keyboard("{Meta>}k{/Meta}")
    await userEvent.click(
      await screen.findByRole("option", {
        name: "Pop du dernier stash (stash@{0})",
      })
    )

    expect(
      await screen.findByText(/^stash@\{0\} appliqué avec un conflit/)
    ).toBeInTheDocument()
  })
})

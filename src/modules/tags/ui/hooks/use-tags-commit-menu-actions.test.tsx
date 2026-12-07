import { fireEvent, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it } from "vitest"

import { MOCK_REPOSITORIES } from "@/modules/repositories/infrastructure/mock/mock-machine"
import { MOCK_LOCAL_ONLY_TAG } from "@/shared/infrastructure/mock/mock-seed"
import { renderWithRepository } from "@/test/branches"
import { instantMocks } from "@/test/render-app"

const { gitzourite } = MOCK_REPOSITORIES

/** The graph's row of the commit `sha`, which shows its short sha. */
async function rowOf(sha: string): Promise<HTMLElement> {
  const list = await screen.findByRole("listbox", {
    name: "Historique des commits",
  })
  return waitFor(() => {
    const row = within(list)
      .getAllByRole("option")
      .find((candidate) => candidate.textContent.includes(sha.slice(0, 7)))
    if (row === undefined) throw new Error("no row yet")
    return row
  })
}

describe("The tags' entries in a commit's menu", () => {
  it("delete the tag the graph labels the commit with", async () => {
    const mocks = instantMocks()
    const repository = mocks.world.repository(gitzourite.path)
    const target = repository.tag(MOCK_LOCAL_ONLY_TAG)?.target
    if (target === undefined) throw new Error("fixture")
    renderWithRepository(gitzourite, mocks)

    fireEvent.contextMenu(await rowOf(target))
    const menu = await screen.findByRole("menu", {
      name: `Actions sur le commit ${target.slice(0, 7)}`,
    })
    expect(
      within(menu).getByRole("group", { name: `Tag ${MOCK_LOCAL_ONLY_TAG}` })
    ).toBeInTheDocument()
    await userEvent.click(
      within(menu).getByRole("menuitem", { name: "Supprimer localement" })
    )
    const dialog = await screen.findByRole("alertdialog", {
      name: `Supprimer le tag ${MOCK_LOCAL_ONLY_TAG} localement ?`,
    })
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Supprimer" })
    )

    expect(
      await screen.findByText(`Tag ${MOCK_LOCAL_ONLY_TAG} supprimé localement.`)
    ).toBeInTheDocument()
    expect(repository.tag(MOCK_LOCAL_ONLY_TAG)).toBeUndefined()
  })
})

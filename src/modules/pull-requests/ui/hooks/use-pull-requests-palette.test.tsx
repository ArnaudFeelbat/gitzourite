import { screen, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"

import { MOCK_REPOSITORIES } from "@/modules/repositories/infrastructure/mock/mock-machine"
import { renderWithPullRequests } from "@/test/pull-requests"

const { gitzourite, brouillon } = MOCK_REPOSITORIES

async function openPalette(): Promise<HTMLElement> {
  await userEvent.keyboard("{Meta>}k{/Meta}")
  return screen.findByRole("dialog", { name: "Palette de commandes" })
}

describe("usePullRequestsPalette", () => {
  it("opens a pull request found by its number or title", async () => {
    renderWithPullRequests(gitzourite)
    await screen.findByRole("list", { name: "Pull requests ouvertes" })
    const palette = await openPalette()

    await userEvent.click(
      within(palette).getByRole("option", {
        name: "Ouvrir la pull request #42 : Speed up the file watcher",
      })
    )

    expect(
      await screen.findByRole("article", { name: "Pull request #42" })
    ).toBeInTheDocument()
  })

  it("brings the keyboard to the list", async () => {
    renderWithPullRequests(gitzourite)
    const list = await screen.findByRole("list", {
      name: "Pull requests ouvertes",
    })
    const palette = await openPalette()

    await userEvent.click(
      within(palette).getByRole("option", { name: "Aller aux pull requests" })
    )

    const [first] = within(list).getAllByRole("button")
    await vi.waitFor(() => {
      expect(first).toHaveFocus()
    })
  })

  it("brings the keyboard to the section when nothing is listed", async () => {
    renderWithPullRequests(brouillon)
    await screen.findByText(/n’a pas de remote origin/)
    const palette = await openPalette()

    expect(
      within(palette).queryByRole("option", { name: /^Ouvrir la pull request/ })
    ).not.toBeInTheDocument()
    await userEvent.click(
      within(palette).getByRole("option", { name: "Aller aux pull requests" })
    )

    await vi.waitFor(() => {
      expect(
        screen.getByRole("region", { name: "Pull requests" })
      ).toHaveFocus()
    })
  })
})

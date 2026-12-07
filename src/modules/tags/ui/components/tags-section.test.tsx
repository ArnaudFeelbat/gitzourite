import { fireEvent, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"

import type { KnownRepository } from "@/modules/repositories"
import { MOCK_REPOSITORIES } from "@/modules/repositories/infrastructure/mock/mock-machine"
import { GatewayError } from "@/shared/application"
import { instantClock } from "@/shared/infrastructure/mock/mock-clock"
import { renderWithRepository } from "@/test/branches"
import { instantMocks } from "@/test/render-app"
import { renderWithTags } from "@/test/tags"

import { MockTagCatalog } from "../../infrastructure/mock/mock-tag-catalog"

const { gitzourite, brouillon } = MOCK_REPOSITORIES

async function tagList(): Promise<HTMLElement> {
  return screen.findByRole("listbox", { name: "Tags locaux" })
}

/** The app on `repository`, whose tag listing fails until `recover`. */
function renderWithFailingTags(repository: KnownRepository) {
  const mocks = instantMocks()
  const catalog = new MockTagCatalog(mocks.world, instantClock)
  const list = vi
    .spyOn(catalog, "list")
    .mockRejectedValue(new GatewayError("failed", { details: "fatal: boom" }))
  renderWithTags(repository, { catalog }, mocks)
  return {
    recover: () => {
      list.mockRestore()
    },
  }
}

describe("TagsSection", () => {
  it("lists the local tags, how many, and folds away", async () => {
    renderWithRepository(gitzourite)

    const list = await tagList()
    const names = within(list)
      .getAllByRole("option")
      .map((row) => row.getAttribute("aria-label"))
    expect(names).toContain("v0.1.0")
    expect(names).toContain("essai-local")
    expect(names).toEqual([...names].sort())

    const heading = within(
      screen.getByRole("heading", { name: "Tags" })
    ).getByRole("button")
    expect(heading).toHaveTextContent(String(names.length))
    await userEvent.click(heading)
    await waitFor(() => {
      expect(
        screen.queryByRole("listbox", { name: "Tags locaux" })
      ).not.toBeInTheDocument()
    })
  })

  it("says a repository has no tag", async () => {
    renderWithRepository(brouillon)

    expect(
      await screen.findByText("Aucun tag dans ce dépôt.")
    ).toBeInTheDocument()
  })

  it("says the tags could not be read, and reads them again on Retry", async () => {
    const { recover } = renderWithFailingTags(gitzourite)

    const alert = await waitFor(() => {
      const found = screen
        .getAllByRole("alert")
        .find((candidate) =>
          candidate.textContent.includes("Les tags n’ont pas pu être lus.")
        )
      if (found === undefined) throw new Error("no failure yet")
      return found
    })
    recover()
    await userEvent.click(
      within(alert).getByRole("button", { name: "Réessayer" })
    )

    expect(await tagList()).toBeInTheDocument()
  })

  it("is walked with the arrows, and opens a tag's menu with Shift+F10", async () => {
    renderWithRepository(gitzourite)
    const [first, second] = within(await tagList()).getAllByRole("option")
    if (first === undefined || second === undefined) throw new Error("fixture")
    expect(first).toHaveAttribute("tabindex", "0")
    expect(second).toHaveAttribute("tabindex", "-1")

    first.focus()
    await userEvent.keyboard("{ArrowDown}")
    expect(second).toHaveFocus()
    expect(second).toHaveAttribute("tabindex", "0")
    fireEvent.keyDown(second, { key: "F10", shiftKey: true })

    const menu = await screen.findByRole("menu", {
      name: `Tag ${second.getAttribute("aria-label") ?? ""}`,
    })
    expect(
      within(menu)
        .getAllByRole("menuitem")
        .map((item) => item.getAttribute("aria-label"))
    ).toEqual([
      "Supprimer localement",
      "Supprimer sur origin",
      "Supprimer localement et sur origin",
    ])
  })
})

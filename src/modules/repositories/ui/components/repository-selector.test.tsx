import { screen, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it } from "vitest"

import { renderApp } from "@/test/render-app"
import { instantRepositories, known } from "@/test/repositories"

import { folderOfRepository, parseRepositoryPath } from "../../domain/path"
import type { KnownRepository } from "../../domain/repository"
import { MOCK_REPOSITORIES } from "../../infrastructure/mock/mock-machine"

const { gitzourite, canopee } = MOCK_REPOSITORIES

function elsewhere(index: number): KnownRepository {
  const path = parseRepositoryPath(`/Users/vous/Ailleurs/depot-${index}`)
  if (path === null) throw new Error("fixture")
  return { path, name: `depot-${index}` }
}

/**
 * Opens the menu from the keyboard. A click would not do in jsdom: with
 * every element at (0, 0), the resizable panels' separators take the
 * pointerdown, and the menu opens on the mousedown that follows it.
 */
async function openMenu(trigger: string): Promise<void> {
  ;(await screen.findByRole("button", { name: trigger })).focus()
  await userEvent.keyboard("{Enter}")
  await screen.findByRole("menu")
}

describe("RepositorySelector", () => {
  it("lists the recents, most recent first, and opens one", async () => {
    renderApp("/", {
      repositories: instantRepositories({
        kept: {
          tabs: [],
          activePath: null,
          recents: [known(canopee), known(gitzourite)],
        },
      }),
    })

    await openMenu("Aucun dépôt")
    const items = screen
      .getAllByRole("menuitem")
      .map((item) => item.textContent)
    expect(items.slice(0, 2)).toEqual(["canopee", "gitzourite"])

    await userEvent.click(screen.getByRole("menuitem", { name: "gitzourite" }))

    expect(
      await screen.findByRole("tab", { name: "gitzourite", selected: true })
    ).toBeInTheDocument()
  })

  it("keeps ten recents, the one just opened first", async () => {
    renderApp("/", {
      repositories: instantRepositories({
        kept: {
          tabs: [],
          activePath: null,
          recents: Array.from({ length: 10 }, (_, index) => elsewhere(index)),
        },
        picks: { "open-repository": [folderOfRepository(canopee.path)] },
      }),
    })

    await openMenu("Aucun dépôt")
    await userEvent.click(
      screen.getByRole("menuitem", { name: /Ouvrir un dépôt…/ })
    )
    await screen.findByRole("tab", { name: "canopee" })
    await openMenu("canopee")

    const recents = within(screen.getByRole("group", { name: "Récents" }))
      .getAllByRole("menuitem")
      .map((item) => item.textContent)
    expect(recents).toHaveLength(10)
    expect(recents[0]).toBe("canopee")
    expect(recents).not.toContain("depot-9")
  })

  it("says when there is no recent repository yet", async () => {
    renderApp()

    await openMenu("Aucun dépôt")

    expect(
      screen.getByRole("menuitem", { name: "Aucun dépôt récent" })
    ).toHaveAttribute("aria-disabled", "true")
  })
})

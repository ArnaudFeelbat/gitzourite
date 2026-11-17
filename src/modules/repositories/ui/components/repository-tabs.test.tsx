import { act, screen, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it } from "vitest"

import { renderApp } from "@/test/render-app"
import { instantRepositories, known } from "@/test/repositories"

import { folderOfRepository } from "../../domain/path"
import { MOCK_REPOSITORIES } from "../../infrastructure/mock/mock-machine"

const { gitzourite, canopee, lanterne } = MOCK_REPOSITORIES

function threeTabs(active: typeof gitzourite) {
  return {
    tabs: [known(gitzourite), known(canopee), known(lanterne)],
    activePath: active.path,
    recents: [],
  }
}

/** Presses Cmd+`letter` as the window would, and says if it was taken. */
function pressCommand(letter: string): boolean {
  const event = new KeyboardEvent("keydown", {
    key: letter,
    metaKey: true,
    bubbles: true,
    cancelable: true,
  })
  act(() => {
    document.body.dispatchEvent(event)
  })
  return event.defaultPrevented
}

describe("RepositoryTabs", () => {
  it("shows a tab when it is clicked, and its HEAD in the toolbar", async () => {
    renderApp("/", {
      repositories: instantRepositories({ kept: threeTabs(gitzourite) }),
    })

    await userEvent.click(await screen.findByRole("tab", { name: "canopee" }))

    expect(
      screen.getByRole("tab", { name: "canopee", selected: true })
    ).toBeInTheDocument()
    const toolbar = screen.getByRole("toolbar", { name: "Actions du dépôt" })
    expect(
      await within(toolbar).findByRole("button", { name: "feat/onglets" })
    ).toBeInTheDocument()
  })

  it("focuses a repository already open rather than opening it twice", async () => {
    renderApp("/", {
      repositories: instantRepositories({
        kept: threeTabs(lanterne),
        picks: { "open-repository": [folderOfRepository(canopee.path)] },
      }),
    })
    await screen.findByRole("tab", { name: "lanterne", selected: true })

    // From the keyboard: see repository-selector.test.tsx.
    screen.getByRole("button", { name: "lanterne" }).focus()
    await userEvent.keyboard("{Enter}")
    await userEvent.click(
      await screen.findByRole("menuitem", { name: /Ouvrir un dépôt…/ })
    )

    expect(
      await screen.findByRole("tab", { name: "canopee", selected: true })
    ).toBeInTheDocument()
    expect(screen.getAllByRole("tab")).toHaveLength(3)
  })

  it("closing the tab shown shows its neighbour to the right", async () => {
    renderApp("/", {
      repositories: instantRepositories({ kept: threeTabs(canopee) }),
    })
    await screen.findByRole("tab", { name: "canopee", selected: true })

    await userEvent.click(
      screen.getByRole("button", { name: "Fermer canopee" })
    )

    expect(
      screen.getByRole("tab", { name: "lanterne", selected: true })
    ).toBeInTheDocument()
    expect(
      screen.queryByRole("tab", { name: "canopee" })
    ).not.toBeInTheDocument()
  })

  it("closing the last tab on the right shows the one to its left", async () => {
    renderApp("/", {
      repositories: instantRepositories({ kept: threeTabs(lanterne) }),
    })
    await screen.findByRole("tab", { name: "lanterne", selected: true })

    await userEvent.click(
      screen.getByRole("button", { name: "Fermer lanterne" })
    )

    expect(
      screen.getByRole("tab", { name: "canopee", selected: true })
    ).toBeInTheDocument()
  })

  it("closes the tab shown on Cmd+W, keeping the window open", async () => {
    renderApp("/", {
      repositories: instantRepositories({ kept: threeTabs(gitzourite) }),
    })
    await screen.findByRole("tab", { name: "gitzourite", selected: true })

    expect(pressCommand("w")).toBe(true)

    expect(
      await screen.findByRole("tab", { name: "canopee", selected: true })
    ).toBeInTheDocument()
    expect(screen.getAllByRole("tab")).toHaveLength(2)
  })

  it("leaves Cmd+W to the window once no tab is open", async () => {
    renderApp()
    await screen.findByRole("heading", { name: "Aucun dépôt ouvert" })

    expect(pressCommand("w")).toBe(false)
  })

  it("comes back to the empty state once every tab is closed", async () => {
    renderApp("/", {
      repositories: instantRepositories({
        kept: { tabs: [known(canopee)], activePath: canopee.path, recents: [] },
      }),
    })

    await userEvent.click(
      await screen.findByRole("button", { name: "Fermer canopee" })
    )

    expect(
      await screen.findByRole("heading", { name: "Aucun dépôt ouvert" })
    ).toBeInTheDocument()
    expect(screen.queryByRole("tablist")).not.toBeInTheDocument()
  })
})

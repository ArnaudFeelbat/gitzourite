import { screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it } from "vitest"

import { renderApp } from "@/test/render-app"
import { instantRepositories, known } from "@/test/repositories"

import { folderOfRepository } from "../../domain/path"
import { MOCK_REPOSITORIES } from "../../infrastructure/mock/mock-machine"

const { gitzourite, canopee } = MOCK_REPOSITORIES

async function openPalette(): Promise<void> {
  await screen.findByRole("toolbar", { name: "Actions du dépôt" })
  await userEvent.keyboard("{Meta>}k{/Meta}")
  await screen.findByRole("dialog", { name: "Palette de commandes" })
}

describe("The repositories' palette entries", () => {
  it("offers to open a repository and each recent, and no tab to close", async () => {
    renderApp("/", {
      repositories: instantRepositories({
        kept: { tabs: [], activePath: null, recents: [known(canopee)] },
      }),
    })

    await openPalette()

    expect(
      screen.getByRole("option", { name: "Ouvrir un dépôt⌘O" })
    ).toBeInTheDocument()
    expect(
      screen.getByRole("option", { name: "Ouvrir canopee" })
    ).toBeInTheDocument()
    expect(
      screen.queryByRole("option", { name: /Fermer l’onglet/ })
    ).not.toBeInTheDocument()
  })

  it("opens a recent", async () => {
    renderApp("/", {
      repositories: instantRepositories({
        kept: { tabs: [], activePath: null, recents: [known(canopee)] },
      }),
    })
    await openPalette()

    await userEvent.click(
      screen.getByRole("option", { name: "Ouvrir canopee" })
    )

    expect(
      await screen.findByRole("tab", { name: "canopee", selected: true })
    ).toBeInTheDocument()
  })

  it("closes the tab shown", async () => {
    renderApp("/", {
      repositories: instantRepositories({
        kept: {
          tabs: [known(gitzourite)],
          activePath: gitzourite.path,
          recents: [],
        },
      }),
    })
    await screen.findByRole("tab", { name: "gitzourite" })
    await openPalette()

    await userEvent.click(
      screen.getByRole("option", { name: "Fermer l’onglet⌘W" })
    )

    expect(
      await screen.findByRole("heading", { name: "Aucun dépôt ouvert" })
    ).toBeInTheDocument()
  })

  it("opens a repository on Cmd+O", async () => {
    renderApp("/", {
      repositories: instantRepositories({
        picks: { "open-repository": [folderOfRepository(gitzourite.path)] },
      }),
    })
    await screen.findByRole("heading", { name: "Aucun dépôt ouvert" })

    await userEvent.keyboard("{Meta>}o{/Meta}")

    expect(
      await screen.findByRole("tab", { name: "gitzourite", selected: true })
    ).toBeInTheDocument()
  })
})

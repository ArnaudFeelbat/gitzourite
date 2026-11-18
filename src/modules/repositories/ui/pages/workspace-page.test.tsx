import { screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it } from "vitest"

import { renderApp } from "@/test/render-app"
import { instantRepositories, known } from "@/test/repositories"

import { childFolder, folderOfRepository } from "../../domain/path"
import {
  MOCK_GONE_REPOSITORY,
  MOCK_PROJECTS,
  MOCK_REPOSITORIES,
} from "../../infrastructure/mock/mock-machine"

const { gitzourite, canopee, lanterne } = MOCK_REPOSITORIES

async function toolbar(): Promise<HTMLElement> {
  return screen.findByRole("toolbar", { name: "Actions du dépôt" })
}

describe("WorkspacePage, with no repository open", () => {
  it("opens the picked repository in a tab, its name and HEAD in the toolbar", async () => {
    renderApp("/", {
      repositories: instantRepositories({
        picks: { "open-repository": [folderOfRepository(gitzourite.path)] },
      }),
    })

    await userEvent.click(
      await screen.findByRole("button", { name: "Ouvrir un dépôt" })
    )

    expect(
      await screen.findByRole("tab", { name: "gitzourite", selected: true })
    ).toBeInTheDocument()
    const actions = await toolbar()
    expect(
      within(actions).getByRole("button", { name: "gitzourite" })
    ).toBeInTheDocument()
    expect(
      await within(actions).findByRole("button", { name: "develop" })
    ).toBeInTheDocument()
    expect(
      await screen.findByRole("listbox", { name: "Historique des commits" })
    ).toBeInTheDocument()
  })

  it("opens the repository around a picked subfolder", async () => {
    renderApp("/", {
      repositories: instantRepositories({
        picks: {
          "open-repository": [
            childFolder(folderOfRepository(canopee.path), "src"),
          ],
        },
      }),
    })

    await userEvent.click(
      await screen.findByRole("button", { name: "Ouvrir un dépôt" })
    )

    expect(
      await screen.findByRole("tab", { name: "canopee", selected: true })
    ).toBeInTheDocument()
  })

  it("says a picked folder is in no repository, and opens nothing", async () => {
    renderApp("/", {
      repositories: instantRepositories({
        picks: { "open-repository": [MOCK_PROJECTS] },
      }),
    })

    await userEvent.click(
      await screen.findByRole("button", { name: "Ouvrir un dépôt" })
    )

    expect(
      await screen.findByText("Ce dossier n’est dans aucun dépôt Git.")
    ).toBeInTheDocument()
    expect(screen.queryByRole("tab")).not.toBeInTheDocument()
  })

  it("does nothing when the picker is cancelled", async () => {
    renderApp("/", {
      repositories: instantRepositories({
        picks: { "open-repository": [null] },
      }),
    })

    await userEvent.click(
      await screen.findByRole("button", { name: "Ouvrir un dépôt" })
    )

    expect(
      screen.getByRole("heading", { name: "Aucun dépôt ouvert" })
    ).toBeInTheDocument()
    expect(screen.queryByRole("tab")).not.toBeInTheDocument()
  })

  it("lists the recent repositories, most recent first, and opens one", async () => {
    renderApp("/", {
      repositories: instantRepositories({
        kept: {
          tabs: [],
          activePath: null,
          recents: [known(lanterne), known(canopee), known(gitzourite)],
        },
      }),
    })

    const recents = await screen.findByRole("region", {
      name: "Dépôts récents",
    })
    const names = within(recents)
      .getAllByRole("button")
      .map((button) => button.textContent)
    expect(names).toEqual([
      `lanterne${lanterne.path}`,
      `canopee${canopee.path}`,
      `gitzourite${gitzourite.path}`,
    ])

    await userEvent.click(
      within(recents).getByRole("button", { name: /^canopee/ })
    )

    expect(
      await screen.findByRole("tab", { name: "canopee", selected: true })
    ).toBeInTheDocument()
  })

  it("offers to remove a recent whose folder is gone", async () => {
    renderApp("/", {
      repositories: instantRepositories({
        kept: {
          tabs: [],
          activePath: null,
          recents: [known(canopee), MOCK_GONE_REPOSITORY],
        },
      }),
    })
    const recents = await screen.findByRole("region", {
      name: "Dépôts récents",
    })

    await userEvent.click(
      within(recents).getByRole("button", { name: /^archive-2019/ })
    )
    await userEvent.click(
      await screen.findByRole("button", { name: "Retirer des récents" })
    )

    await waitFor(() => {
      expect(
        within(recents).queryByRole("button", { name: /^archive-2019/ })
      ).not.toBeInTheDocument()
    })
    expect(
      within(recents).getByRole("button", { name: /^canopee/ })
    ).toBeInTheDocument()
    expect(screen.queryByRole("tab")).not.toBeInTheDocument()
  })
})

describe("WorkspacePage, restoring the last launch", () => {
  it("brings the tabs back with the one shown", async () => {
    renderApp("/", {
      repositories: instantRepositories({
        kept: {
          tabs: [known(canopee), known(lanterne)],
          activePath: lanterne.path,
          recents: [],
        },
      }),
    })

    expect(
      await screen.findByRole("tab", { name: "lanterne", selected: true })
    ).toBeInTheDocument()
    expect(
      screen.getByRole("tab", { name: "canopee", selected: false })
    ).toBeInTheDocument()
    expect(
      await within(await toolbar()).findByRole("button", {
        name: /^HEAD détachée [0-9a-f]{7}$/,
      })
    ).toBeInTheDocument()
  })

  it("drops a tab whose repository is gone, and says so", async () => {
    renderApp("/", {
      repositories: instantRepositories({
        kept: {
          tabs: [known(canopee), MOCK_GONE_REPOSITORY],
          activePath: MOCK_GONE_REPOSITORY.path,
          recents: [],
        },
      }),
    })

    expect(
      await screen.findByText(
        "Onglet fermé : « archive-2019 » n’est plus un dépôt Git."
      )
    ).toBeInTheDocument()
    expect(
      screen.getByRole("tab", { name: "canopee", selected: true })
    ).toBeInTheDocument()
    expect(
      screen.queryByRole("tab", { name: "archive-2019" })
    ).not.toBeInTheDocument()
  })

  it("shows an unborn branch by its name", async () => {
    renderApp("/", {
      repositories: instantRepositories({
        kept: {
          tabs: [known(MOCK_REPOSITORIES.brouillon)],
          activePath: MOCK_REPOSITORIES.brouillon.path,
          recents: [],
        },
      }),
    })

    expect(
      await within(await toolbar()).findByRole("button", { name: "main" })
    ).toBeInTheDocument()
  })
})

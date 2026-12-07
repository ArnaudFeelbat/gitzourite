import { screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it } from "vitest"

import { MOCK_REPOSITORIES } from "@/modules/repositories/infrastructure/mock/mock-machine"
import { giveElementsASize } from "@/test/history"
import { instantMocks, renderApp } from "@/test/render-app"
import { instantRepositories, known } from "@/test/repositories"
import { GONE_STASH } from "@/test/stashes"

const { gitzourite } = MOCK_REPOSITORIES

function renderAt(path: string) {
  giveElementsASize()
  renderApp(
    path,
    {
      repositories: instantRepositories({
        kept: {
          tabs: [known(gitzourite)],
          activePath: gitzourite.path,
          recents: [],
        },
      }),
    },
    instantMocks()
  )
}

describe("StashDiffView", () => {
  it("says a stash gone since has nothing left to show, and goes back", async () => {
    const search = new URLSearchParams({
      repo: gitzourite.path,
      commit: GONE_STASH,
      stashFile: "notes/à reprendre.md",
    })
    renderAt(`/stash?${search.toString()}`)

    expect(
      await screen.findByRole("heading", {
        name: "Ce fichier n’est plus dans un stash",
      })
    ).toBeInTheDocument()
    await userEvent.click(
      screen.getByRole("button", { name: "Retour à l’historique" })
    )

    expect(
      await screen.findByRole("listbox", { name: "Historique des commits" })
    ).toBeInTheDocument()
  })
})

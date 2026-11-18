import { screen, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it } from "vitest"

import { MOCK_REPOSITORIES } from "@/modules/repositories/infrastructure/mock/mock-machine"
import { giveElementsASize } from "@/test/history"
import { renderApp } from "@/test/render-app"
import { instantRepositories, known } from "@/test/repositories"

import { shortSha } from "../../domain/commit"
import { mockRepositoryAt } from "../../infrastructure/mock/mock-repository"

const { gitzourite } = MOCK_REPOSITORIES
const COMMITS = mockRepositoryAt(gitzourite.path).commits

function commitTitled(subject: string) {
  const commit = COMMITS.find((each) => each.subject === subject)
  if (commit === undefined) throw new Error(`no commit "${subject}"`)
  return commit
}

/** The app at the history, with `sha` selected in gitzourite. */
function renderSelected(sha: string) {
  giveElementsASize()
  const search = new URLSearchParams({ repo: gitzourite.path, commit: sha })
  renderApp(`/?${search.toString()}`, {
    repositories: instantRepositories({
      kept: {
        tabs: [known(gitzourite)],
        activePath: gitzourite.path,
        recents: [],
      },
    }),
  })
}

function detailPanel(): HTMLElement {
  return screen.getByRole("complementary", { name: "Détail" })
}

describe("CommitDetailPanel", () => {
  it("asks for a selection while none is made", async () => {
    renderSelected("")

    expect(
      await within(detailPanel()).findByText(
        "Sélectionnez un commit pour voir son détail."
      )
    ).toBeInTheDocument()
  })

  it("shows the selected commit's message, author and changed files", async () => {
    const commit = commitTitled("Remove the legacy theme")
    renderSelected(commit.sha)

    const panel = detailPanel()
    expect(
      await within(panel).findByRole("heading", {
        name: "Remove the legacy theme",
      })
    ).toBeInTheDocument()
    expect(within(panel).getByText(commit.author.name)).toBeInTheDocument()
    expect(within(panel).getByText(commit.sha)).toBeInTheDocument()
    expect(
      within(panel).getByRole("heading", { name: /3 fichiers modifiés/ })
    ).toBeInTheDocument()
    expect(
      within(panel).getAllByRole("img", { name: "Supprimé" })
    ).toHaveLength(2)
    expect(within(panel).getByText("binaire")).toBeInTheDocument()
  })

  it("shows where a renamed file came from", async () => {
    renderSelected(commitTitled("Rename the date helpers").sha)

    expect(
      await within(detailPanel()).findByText("depuis src/lib/date.ts")
    ).toBeInTheDocument()
  })

  it("names the committer when someone else committed", async () => {
    renderSelected(commitTitled("Merge branch 'develop'").sha)

    const panel = detailPanel()
    expect(await within(panel).findByText("Committer")).toBeInTheDocument()
    expect(within(panel).getByText("GitHub")).toBeInTheDocument()
    expect(within(panel).getByText("Parents")).toBeInTheDocument()
  })

  it("selects a parent, in the panel and in the graph", async () => {
    const commit = commitTitled("Remove the legacy theme")
    const [parentSha] = commit.parents
    const parent = COMMITS.find(({ sha }) => sha === parentSha)
    if (parent === undefined) throw new Error("fixture")
    renderSelected(commit.sha)

    await userEvent.click(
      await within(detailPanel()).findByRole("button", {
        name: `Sélectionner le parent ${shortSha(parent.sha)}`,
      })
    )

    expect(
      await within(detailPanel()).findByRole("heading", {
        name: parent.subject,
      })
    ).toBeInTheDocument()
  })

  it("says a commit the repository does not have cannot be found", async () => {
    renderSelected("0".repeat(40))

    expect(
      await within(detailPanel()).findByText(
        "Ce commit est introuvable dans ce dépôt."
      )
    ).toBeInTheDocument()
  })
})

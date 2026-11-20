import { screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it } from "vitest"

import { MOCK_REPOSITORIES } from "@/modules/repositories/infrastructure/mock/mock-machine"
import { giveElementsASize, seededHistory } from "@/test/history"
import { renderApp } from "@/test/render-app"
import { instantRepositories, known } from "@/test/repositories"

import { shortSha } from "../../domain/commit"

const { gitzourite } = MOCK_REPOSITORIES
const COMMITS = seededHistory(gitzourite.path).commits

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

async function graph(): Promise<HTMLElement> {
  return screen.findByRole("listbox", { name: "Historique des commits" })
}

/** The detail panel, once the open repository is read and shows it. */
async function detailPanel(): Promise<HTMLElement> {
  return screen.findByRole("complementary", { name: "Détail" })
}

describe("CommitDetailPanel", () => {
  it("leaves the panel out while no commit is selected", async () => {
    renderSelected("")

    expect(await graph()).toBeInTheDocument()
    expect(
      screen.queryByRole("complementary", { name: "Détail" })
    ).not.toBeInTheDocument()
  })

  it("shows the panel once a commit is selected in the graph", async () => {
    renderSelected("")
    const [row] = within(await graph()).getAllByRole("option")
    const commit = COMMITS.find(({ subject }) =>
      row?.textContent.includes(subject)
    )
    if (row === undefined || commit === undefined) throw new Error("fixture")

    await userEvent.click(row)

    expect(
      await within(await detailPanel()).findByRole("heading", {
        name: commit.subject,
      })
    ).toBeInTheDocument()
  })

  it("shows the selected commit's message, author and changed files", async () => {
    const commit = commitTitled("Remove the legacy theme")
    renderSelected(commit.sha)

    const panel = await detailPanel()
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
      await within(await detailPanel()).findByText("depuis src/lib/date.ts")
    ).toBeInTheDocument()
  })

  it("names the committer when someone else committed", async () => {
    renderSelected(commitTitled("Merge branch 'develop'").sha)

    const panel = await detailPanel()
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
      await within(await detailPanel()).findByRole("button", {
        name: `Sélectionner le parent ${shortSha(parent.sha)}`,
      })
    )

    expect(
      await within(await detailPanel()).findByRole("heading", {
        name: parent.subject,
      })
    ).toBeInTheDocument()
  })

  it("says a commit the repository does not have cannot be found", async () => {
    renderSelected("0".repeat(40))

    expect(
      await within(await detailPanel()).findByText("Commit introuvable.")
    ).toBeInTheDocument()
  })

  it("closes with its button, the selection cleared and the graph focused", async () => {
    renderSelected(commitTitled("Remove the legacy theme").sha)

    await userEvent.click(
      within(await detailPanel()).getByRole("button", {
        name: "Fermer le détail",
      })
    )

    await waitFor(() => {
      expect(
        screen.queryByRole("complementary", { name: "Détail" })
      ).not.toBeInTheDocument()
    })
    const list = await graph()
    expect(
      within(list)
        .getAllByRole("option")
        .filter((row) => row.getAttribute("aria-selected") === "true")
    ).toHaveLength(0)
    expect(list).toHaveFocus()
  })

  it("closes with Escape from inside it", async () => {
    renderSelected(commitTitled("Remove the legacy theme").sha)
    // Not the close button: its tooltip, open while it has the focus,
    // takes the first Escape, as a tooltip does.
    const file = await within(await detailPanel()).findByRole("button", {
      name: "Voir le diff de src/index.css",
    })
    file.focus()

    await userEvent.keyboard("{Escape}")

    await waitFor(() => {
      expect(
        screen.queryByRole("complementary", { name: "Détail" })
      ).not.toBeInTheDocument()
    })
    expect(await graph()).toHaveFocus()
  })

  it("takes the focus itself, so Escape closes it after a click on its text", async () => {
    renderSelected(commitTitled("Remove the legacy theme").sha)
    const panel = await detailPanel()
    // What a browser does on a click on text nothing inside takes: focus
    // the nearest focusable ancestor. jsdom hit-tests the resize handle
    // instead, every box being empty, so the click is not played here.
    panel.focus()
    expect(panel).toHaveFocus()

    await userEvent.keyboard("{Escape}")

    await waitFor(() => {
      expect(
        screen.queryByRole("complementary", { name: "Détail" })
      ).not.toBeInTheDocument()
    })
  })

  it("keeps Escape for the graph while the focus is out of the panel", async () => {
    renderSelected(commitTitled("Remove the legacy theme").sha)
    await detailPanel()
    const list = await graph()
    list.focus()

    await userEvent.keyboard("{Escape}")

    expect(
      screen.getByRole("complementary", { name: "Détail" })
    ).toBeInTheDocument()
  })

  it("forgets every commit of a multiple selection once closed", async () => {
    renderSelected("")
    const [first, , third] = within(await graph()).getAllByRole("option")
    if (first === undefined || third === undefined) throw new Error("fixture")
    await userEvent.click(first)
    await detailPanel()
    const user = userEvent.setup()
    await user.keyboard("{Meta>}")
    await user.click(third)
    await user.keyboard("{/Meta}")
    await waitFor(() => {
      expect(third).toHaveAttribute("aria-selected", "true")
    })

    await userEvent.click(
      within(await detailPanel()).getByRole("button", {
        name: "Fermer le détail",
      })
    )

    await waitFor(() => {
      expect(
        within(screen.getByRole("listbox", { name: "Historique des commits" }))
          .getAllByRole("option")
          .filter((row) => row.getAttribute("aria-selected") === "true")
      ).toHaveLength(0)
    })
    expect(
      screen.queryByRole("complementary", { name: "Détail" })
    ).not.toBeInTheDocument()
  })
})

import { screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it } from "vitest"

import { MOCK_REPOSITORIES } from "@/modules/repositories/infrastructure/mock/mock-machine"
import { MOCK_UNREADABLE_FILE } from "@/shared/infrastructure/mock/mock-seed"
import { giveElementsASize, seededHistory } from "@/test/history"
import { renderApp } from "@/test/render-app"
import { instantRepositories, known } from "@/test/repositories"

const { gitzourite } = MOCK_REPOSITORIES

function commitTitled(subject: string) {
  const commit = seededHistory(gitzourite.path).commits.find(
    (each) => each.subject === subject
  )
  if (commit === undefined) throw new Error(`no commit "${subject}"`)
  return commit
}

/** The app at the history, at `params` (the selection and an open file). */
function renderAt(params: Record<string, string>) {
  giveElementsASize()
  renderApp(`/?${new URLSearchParams(params).toString()}`, {
    repositories: instantRepositories({
      kept: {
        tabs: [known(gitzourite)],
        activePath: gitzourite.path,
        recents: [],
      },
    }),
  })
}

/** The detail panel, once the open repository is read and shows it. */
async function detailPanel(): Promise<HTMLElement> {
  return screen.findByRole("complementary", { name: "Détail" })
}

describe("FileDiffView", () => {
  it("opens a changed file's diff in place of the graph", async () => {
    const commit = commitTitled("Remove the legacy theme")
    renderAt({ repo: gitzourite.path, commit: commit.sha })

    await userEvent.click(
      await within(await detailPanel()).findByRole("button", {
        name: "Voir le diff de src/index.css",
      })
    )

    const diff = await screen.findByRole("region", {
      name: "Diff de src/index.css",
    })
    expect(
      within(diff).getAllByText(/^@@ -\d+,\d+ \+\d+,\d+ @@/).length
    ).toBeGreaterThan(0)
    expect(within(diff).getAllByText("Ajoutée").length).toBeGreaterThan(0)
    expect(
      screen.queryByRole("listbox", { name: "Historique des commits" })
    ).not.toBeInTheDocument()
    expect(
      within(await detailPanel()).getByRole("button", {
        name: "Voir le diff de src/index.css",
      })
    ).toHaveAttribute("aria-current", "true")
  })

  it("goes back to the graph on Escape, the selection kept and focused", async () => {
    const commit = commitTitled("Remove the legacy theme")
    renderAt({
      repo: gitzourite.path,
      commit: commit.sha,
      file: "src/index.css",
    })
    await screen.findByRole("region", { name: "Diff de src/index.css" })

    await userEvent.keyboard("{Escape}")

    const graph = await screen.findByRole("listbox", {
      name: "Historique des commits",
    })
    await waitFor(() => {
      expect(graph).toHaveFocus()
    })
    // The rows near the selection are not laid out in jsdom; the detail
    // panel says the selection is kept.
    expect(
      within(await detailPanel()).getByRole("heading", {
        name: "Remove the legacy theme",
      })
    ).toBeInTheDocument()
  })

  it("goes back with its back control", async () => {
    const commit = commitTitled("Remove the legacy theme")
    renderAt({
      repo: gitzourite.path,
      commit: commit.sha,
      file: "src/index.css",
    })

    await userEvent.click(
      await screen.findByRole("button", { name: /Retour à l’historique/ })
    )

    expect(
      await screen.findByRole("listbox", { name: "Historique des commits" })
    ).toBeInTheDocument()
  })

  it("says a binary file has no line diff", async () => {
    renderAt({
      repo: gitzourite.path,
      commit: commitTitled("Add the application logo").sha,
      file: "public/logo.png",
    })

    expect(
      await screen.findByRole("heading", { name: "Fichier binaire" })
    ).toBeInTheDocument()
  })

  it("says a pure rename changes no line, and names both paths", async () => {
    renderAt({
      repo: gitzourite.path,
      commit: commitTitled("Rename the date helpers").sha,
      file: "src/shared/format-date.ts",
      from: "src/lib/date.ts",
    })

    expect(
      await screen.findByRole("heading", { name: "Aucune ligne modifiée" })
    ).toBeInTheDocument()
    expect(
      screen.getByText("src/lib/date.ts → src/shared/format-date.ts")
    ).toBeInTheDocument()
  })

  it("says a huge diff was cut short", async () => {
    renderAt({
      repo: gitzourite.path,
      commit: commitTitled("Vendor the generated GitHub schema").sha,
      file: "src/generated/github-schema.ts",
    })

    expect(
      await screen.findByText(/^Tronqué aux 5000 premières lignes/)
    ).toBeInTheDocument()
  })

  it("says the diff failed, with git's words", async () => {
    renderAt({
      repo: gitzourite.path,
      commit: commitTitled("Document the unreadable case").sha,
      file: MOCK_UNREADABLE_FILE,
    })

    expect(
      await screen.findByRole("heading", { name: "Le diff n’a pas pu être lu" })
    ).toBeInTheDocument()
    await userEvent.click(screen.getByRole("button", { name: "Détails" }))
    expect(
      await screen.findByText(/fatal: unable to read blob/)
    ).toBeInTheDocument()
  })
})

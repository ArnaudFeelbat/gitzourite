import { fireEvent, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it } from "vitest"

import { MOCK_REPOSITORIES } from "@/modules/repositories/infrastructure/mock/mock-machine"
import type { KnownRepository } from "@/modules/repositories/domain/repository"
import { GatewayError } from "@/shared/application"
import { instantClock } from "@/shared/infrastructure/mock/mock-clock"
import type { MockEnvironment } from "@/shared/infrastructure/mock/mock-environment"
import { renderWithRepository } from "@/test/branches"
import { giveElementsASize } from "@/test/history"
import { instantMocks, renderApp } from "@/test/render-app"
import { instantRepositories, known } from "@/test/repositories"

import type { IntegrationOverrides } from "../../composition"
import { MockFileOpener } from "../../infrastructure/mock/mock-file-opener"

const { gitzourite, lanterne } = MOCK_REPOSITORIES

// lanterne's seeded conflicts, in the order the section lists them.
const LANTERNE_CONFLICTS = [
  "docs/guide-en.md",
  "package.json",
  "src/app/app-toolbar.tsx",
]

/** The app with `repository` open, the integration's adapters overridden. */
function renderWithIntegration(
  repository: KnownRepository,
  integration: IntegrationOverrides,
  mocks: MockEnvironment = instantMocks()
): void {
  giveElementsASize()
  renderApp(
    "/",
    {
      repositories: instantRepositories({
        kept: {
          tabs: [known(repository)],
          activePath: repository.path,
          recents: [],
        },
      }),
      integration,
    },
    mocks
  )
}

async function graph(): Promise<HTMLElement> {
  return screen.findByRole("listbox", { name: "Historique des commits" })
}

/** Selects the work in progress, and returns the integration's section. */
async function openSection(): Promise<HTMLElement> {
  await userEvent.click(
    await within(await graph()).findByRole("option", { name: /^\/\/ WIP/ })
  )
  return screen.findByRole("region", { name: "Résoudre les conflits" })
}

async function markEveryFileResolved(
  section: HTMLElement,
  paths: readonly string[]
): Promise<void> {
  for (const path of paths) {
    const button = within(section).getByRole("button", {
      name: `Marquer ${path} comme résolu`,
    })
    await userEvent.click(button)
    await waitFor(() => {
      expect(
        within(section).queryByRole("button", {
          name: `Marquer ${path} comme résolu`,
        })
      ).not.toBeInTheDocument()
    })
  }
}

describe("ConflictsSection", () => {
  it("lists the unmerged files above the staging lists, saying how each conflicts", async () => {
    renderWithRepository(lanterne)

    const section = await openSection()

    expect(section).toHaveTextContent("Cherry-pick en cours")
    const rows = within(section).getAllByRole("listitem")
    expect(rows.map((row) => row.textContent)).toEqual([
      "docs/guide-en.mdajouté de leur côté",
      "package.jsonmodifié des deux côtés",
      "src/app/app-toolbar.tsxmodifié des deux côtés",
    ])
    const panel = screen.getByRole("region", { name: "Modifications en cours" })
    const unmerged = within(panel).getByRole("region", { name: /^Conflits/ })
    expect(
      section.compareDocumentPosition(unmerged) &
        Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy()
    // The working copy's own list points to it.
    expect(unmerged).toHaveTextContent(
      "Résolvez-les dans votre éditeur, puis marquez-les résolus dans la section Résoudre les conflits ci-dessus."
    )
  })

  it("marks each file resolved, then continues the cherry-pick into a commit", async () => {
    const mocks = instantMocks()
    const repository = mocks.world.repository(lanterne.path)
    const before = repository.headSha
    renderWithRepository(lanterne, mocks)
    const section = await openSection()
    const resume = within(section).getByRole("button", { name: "Continuer" })
    expect(resume).toHaveAttribute("aria-disabled", "true")

    await markEveryFileResolved(section, LANTERNE_CONFLICTS)

    await waitFor(() => {
      expect(resume).not.toHaveAttribute("aria-disabled", "true")
    })
    expect(section).toHaveTextContent(
      "Aucun fichier en conflit : continuez le cherry-pick."
    )
    await userEvent.click(resume)

    expect(
      await screen.findByText("Le cherry-pick est terminé.")
    ).toBeInTheDocument()
    await waitFor(() => {
      expect(screen.queryByRole("alert")).not.toBeInTheDocument()
    })
    const head = repository.headSha
    if (head === null) throw new Error("fixture")
    expect(head).not.toBe(before)
    expect(
      await within(await graph()).findByRole("option", {
        name: new RegExp(head.slice(0, 7)),
      })
    ).toBeInTheDocument()
  })

  it("hands the keyboard to the graph on the new commit once continued", async () => {
    const mocks = instantMocks()
    const repository = mocks.world.repository(lanterne.path)
    renderWithRepository(lanterne, mocks)
    const section = await openSection()
    await markEveryFileResolved(section, LANTERNE_CONFLICTS)
    const resume = within(section).getByRole("button", { name: "Continuer" })
    await waitFor(() => {
      expect(resume).not.toHaveAttribute("aria-disabled", "true")
    })

    await userEvent.click(resume)

    await waitFor(async () => {
      expect(await graph()).toHaveFocus()
    })
    const head = repository.headSha
    if (head === null) throw new Error("fixture")
    expect(
      within(await graph()).getByRole("option", {
        name: new RegExp(head.slice(0, 7)),
      })
    ).toHaveAttribute("aria-selected", "true")
  })

  it("keeps the keyboard in the list as files leave it, then on Continue", async () => {
    renderWithRepository(lanterne)
    const section = await openSection()
    const [first, second, third] = LANTERNE_CONFLICTS
    const mark = (path: string | undefined) =>
      within(section).getByRole("button", {
        name: `Marquer ${path ?? ""} comme résolu`,
      })
    mark(second).focus()

    await userEvent.keyboard("{Enter}")
    await waitFor(() => {
      expect(mark(third)).toHaveFocus()
    })
    await userEvent.keyboard("{Enter}")
    await waitFor(() => {
      expect(mark(first)).toHaveFocus()
    })
    await userEvent.keyboard("{Enter}")

    await waitFor(() => {
      expect(
        within(section).getByRole("button", { name: "Continuer" })
      ).toHaveFocus()
    })
  })

  it("opens a file in the editor", async () => {
    const mocks = instantMocks()
    const opener = new MockFileOpener(instantClock)
    renderWithIntegration(lanterne, { opener }, mocks)
    const section = await openSection()

    await userEvent.click(
      within(section).getByRole("button", {
        name: "Ouvrir package.json dans l’éditeur",
      })
    )

    await waitFor(() => {
      expect(opener.opened).toEqual([
        { repository: lanterne.path, path: "package.json" },
      ])
    })
  })

  it("says when a file could not be opened", async () => {
    renderWithIntegration(lanterne, {
      opener: {
        open: () =>
          Promise.reject(
            new GatewayError("failed", { details: "no application knows" })
          ),
      },
    })
    const section = await openSection()

    await userEvent.click(
      within(section).getByRole("button", {
        name: "Ouvrir package.json dans l’éditeur",
      })
    )

    expect(
      await screen.findByText(
        "package.json n’a pas pu être ouvert dans l’éditeur."
      )
    ).toBeInTheDocument()
  })

  it("resolves and continues a merge stopped on conflicts into a merge commit", async () => {
    const mocks = instantMocks()
    const repository = mocks.world.repository(gitzourite.path)
    const main = repository.localBranch("main")
    if (main === undefined) throw new Error("fixture")
    repository.setLocalBranch({ ...main, name: "feat/conflit-css" })
    renderWithRepository(gitzourite, mocks)

    fireEvent.contextMenu(
      await within(
        await screen.findByRole("tree", { name: "Branches" })
      ).findByRole("treeitem", { name: /^feat\/conflit-css$/ })
    )
    await userEvent.click(
      within(await screen.findByRole("menu")).getByRole("menuitem", {
        name: "Merger feat/conflit-css dans develop…",
      })
    )
    const dialog = await screen.findByRole("dialog")
    await within(dialog).findByRole("radio", { name: "Merge commit" })
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Merger" })
    )
    const bar = await screen.findByRole("alert")
    expect(bar).toHaveTextContent("Merge en cours")
    expect(bar).toHaveTextContent("2 fichiers en conflit")
    await userEvent.click(
      within(bar).getByRole("button", { name: "Voir les conflits" })
    )
    const section = await screen.findByRole("region", {
      name: "Résoudre les conflits",
    })

    await markEveryFileResolved(section, [
      "package.json",
      "src/app/app-layout.tsx",
    ])
    const resume = within(section).getByRole("button", { name: "Continuer" })
    await waitFor(() => {
      expect(resume).not.toHaveAttribute("aria-disabled", "true")
    })
    await userEvent.click(resume)

    expect(await screen.findByText("Le merge est terminé.")).toBeInTheDocument()
    const head = repository.commit(repository.headSha ?? "")
    expect(head?.parents).toEqual([
      expect.any(String),
      repository.localBranch("feat/conflit-css")?.tip,
    ])
    await waitFor(() => {
      expect(screen.queryByRole("alert")).not.toBeInTheDocument()
    })
  })

  it("continues from the palette once nothing is unmerged", async () => {
    const mocks = instantMocks()
    const repository = mocks.world.repository(lanterne.path)
    for (const path of LANTERNE_CONFLICTS) {
      repository.workTree.resolve(path)
    }
    renderWithRepository(lanterne, mocks)
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Aucun fichier en conflit"
    )

    await userEvent.keyboard("{Control>}k{/Control}")
    await userEvent.click(
      await within(await screen.findByRole("dialog")).findByRole("option", {
        name: "Continuer le cherry-pick",
      })
    )

    expect(
      await screen.findByText("Le cherry-pick est terminé.")
    ).toBeInTheDocument()
    expect(repository.operation).toBeNull()
  })
})

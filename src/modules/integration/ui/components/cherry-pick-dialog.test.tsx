import { fireEvent, screen, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"

import { MOCK_REPOSITORIES } from "@/modules/repositories/infrastructure/mock/mock-machine"
import { GatewayError } from "@/shared/application"
import type { MockCommit } from "@/shared/infrastructure/mock/mock-git-types"
import { giveElementsASize } from "@/test/history"
import { renderWithRepository } from "@/test/branches"
import { commitsHeadLacks } from "@/test/integration"
import { instantMocks, renderApp } from "@/test/render-app"
import { instantRepositories, known } from "@/test/repositories"

import type { CherryPicker } from "../../application/ports/cherry-picker"
import { MockCherryPicker } from "../../infrastructure/mock/mock-cherry-picker"
import { stopsWhenPicked } from "../../infrastructure/mock/mock-integration"

const { gitzourite, lanterne } = MOCK_REPOSITORIES

async function graph(): Promise<HTMLElement> {
  return screen.findByRole("listbox", { name: "Historique des commits" })
}

/** The graph's row of `commit`, which shows its short sha. */
async function rowOf(commit: MockCommit): Promise<HTMLElement> {
  const rows = within(await graph()).getAllByRole("option")
  const row = rows.find((candidate) =>
    candidate.textContent.includes(commit.sha.slice(0, 7))
  )
  if (row === undefined) throw new Error(`fixture: ${commit.subject}`)
  return row
}

/** The rows shown first that HEAD lacks, no merge, and none that conflicts. */
async function cleanPicks(
  commits: readonly MockCommit[]
): Promise<readonly MockCommit[]> {
  const rows = within(await graph()).getAllByRole("option")
  return commits.filter(
    (commit) =>
      !stopsWhenPicked(commit) &&
      rows.some((row) => row.textContent.includes(commit.sha.slice(0, 7)))
  )
}

/** Selects `commits` with Cmd-click, the first one clicked plainly. */
async function select(commits: readonly MockCommit[]): Promise<void> {
  const user = userEvent.setup()
  const [first, ...others] = commits
  if (first === undefined) throw new Error("fixture")
  await user.click(await rowOf(first))
  // The address takes the primary a render later.
  expect(await rowOf(first)).toHaveAttribute("aria-selected", "true")
  await user.keyboard("{Meta>}")
  for (const commit of others) {
    await user.click(await rowOf(commit))
  }
  await user.keyboard("{/Meta}")
}

/** Opens the selection's menu with Shift+F10 and returns its entry. */
async function cherryPickEntry(name: string): Promise<HTMLElement> {
  await userEvent.keyboard("{Shift>}{F10}{/Shift}")
  const menu = await screen.findByRole("menu")
  return within(menu).getByRole("menuitem", { name })
}

describe("CherryPickDialog", () => {
  it("cherry-picks two commits selected with Cmd-click, oldest first, and the graph follows", async () => {
    const mocks = instantMocks()
    const repository = mocks.world.repository(gitzourite.path)
    renderWithRepository(gitzourite, mocks)
    const picks = (await cleanPicks(commitsHeadLacks(repository))).slice(0, 2)
    const [newer, older] = picks
    if (newer === undefined || older === undefined) throw new Error("fixture")
    await select(picks)

    await userEvent.click(await cherryPickEntry("Cherry-pick sur develop…"))

    const dialog = await screen.findByRole("dialog", {
      name: "Cherry-pick de 2 commits sur develop",
    })
    const order = within(dialog).getByRole("list", {
      name: "Ordre d’application, du plus ancien au plus récent",
    })
    expect(
      within(order)
        .getAllByRole("listitem")
        .map((item) => item.textContent)
    ).toEqual([
      `${older.sha.slice(0, 7)}${older.subject}`,
      `${newer.sha.slice(0, 7)}${newer.subject}`,
    ])
    expect(
      within(dialog).getByRole("checkbox", {
        name: "Noter le commit d’origine (-x)",
      })
    ).not.toBeChecked()
    expect(dialog).toHaveTextContent("Applique 2 commits sur develop.")
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Cherry-pick" })
    )

    expect(
      await screen.findByText("2 commits appliqués sur develop.")
    ).toBeInTheDocument()
    expect(
      await within(await graph()).findAllByRole("option", {
        name: new RegExp(newer.subject),
      })
    ).toHaveLength(2)
  })

  it("sends -x when asked, once, however often the button is pressed while git runs", async () => {
    const mocks = instantMocks()
    const repository = mocks.world.repository(gitzourite.path)
    const real = new MockCherryPicker(mocks.world, mocks.clock)
    let finish: () => void = () => undefined
    const cherryPick = vi.fn<CherryPicker["cherryPick"]>(
      (path, request) =>
        new Promise((resolve) => {
          finish = () => {
            resolve(real.cherryPick(path, request))
          }
        })
    )
    const cherryPicker: CherryPicker = { cherryPick }
    giveElementsASize()
    renderApp(
      "/",
      {
        repositories: instantRepositories({
          kept: {
            tabs: [known(gitzourite)],
            activePath: gitzourite.path,
            recents: [],
          },
        }),
        integration: { cherryPicker },
      },
      mocks
    )
    const [pick] = await cleanPicks(commitsHeadLacks(repository))
    if (pick === undefined) throw new Error("fixture")
    fireEvent.contextMenu(await rowOf(pick))
    await userEvent.click(
      within(await screen.findByRole("menu")).getByRole("menuitem", {
        name: "Cherry-pick sur develop…",
      })
    )
    const dialog = await screen.findByRole("dialog", {
      name: "Cherry-pick d’un commit sur develop",
    })

    await userEvent.click(
      within(dialog).getByRole("checkbox", {
        name: "Noter le commit d’origine (-x)",
      })
    )
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Cherry-pick" })
    )
    const running = within(dialog).getByRole("button", {
      name: "Cherry-pick en cours…",
    })
    expect(running).toHaveAttribute("aria-disabled", "true")
    await userEvent.click(running)
    finish()

    expect(
      await screen.findByText("1 commit appliqué sur develop.")
    ).toBeInTheDocument()
    expect(cherryPick).toHaveBeenCalledOnce()
    expect(cherryPick).toHaveBeenCalledWith(gitzourite.path, {
      commits: [pick.sha],
      recordOrigin: true,
    })
  })

  it("is unavailable while a merge commit is selected, saying why", async () => {
    const mocks = instantMocks()
    const repository = mocks.world.repository(gitzourite.path)
    renderWithRepository(gitzourite, mocks)
    const [pick] = await cleanPicks(commitsHeadLacks(repository))
    const rows = within(await graph()).getAllByRole("option")
    const merge = repository.commits.find(
      ({ sha, parents }) =>
        parents.length > 1 &&
        rows.some((row) => row.textContent.includes(sha.slice(0, 7)))
    )
    if (pick === undefined || merge === undefined) throw new Error("fixture")
    await select([pick, merge])

    const entry = await cherryPickEntry("Cherry-pick sur develop…")

    expect(entry).toHaveAttribute("aria-disabled", "true")
    expect(entry).toHaveAccessibleDescription(
      "La sélection contient un commit de merge, qui ne se cherry-picke pas : retirez-le de la sélection."
    )
  })

  it("says the cherry-pick stopped on a conflict", async () => {
    const mocks = instantMocks()
    const repository = mocks.world.repository(gitzourite.path)
    const [base] = commitsHeadLacks(repository)
    const dependencies = repository.commits
      .flatMap(({ files }) => files)
      .find(({ path }) => path === "package.json")
    if (base === undefined || dependencies === undefined) {
      throw new Error("fixture")
    }
    // A branch of its own, newest of all, whose commit changes the file
    // the mock's cherry-picks stop on.
    const date = new Date(Date.UTC(2030, 0, 1))
    const signature = { ...base.author, date }
    const pick: MockCommit = {
      sha: "ab".repeat(20),
      parents: [base.sha],
      author: signature,
      committer: signature,
      subject: "Bump the dependencies",
      body: "",
      files: [dependencies],
    }
    repository.addCommit(pick)
    repository.setLocalBranch({
      name: "chore/deps",
      tip: pick.sha,
      upstream: null,
    })
    renderWithRepository(gitzourite, mocks)

    fireEvent.contextMenu(await rowOf(pick))
    await userEvent.click(
      within(await screen.findByRole("menu")).getByRole("menuitem", {
        name: "Cherry-pick sur develop…",
      })
    )
    await userEvent.click(
      within(await screen.findByRole("dialog")).getByRole("button", {
        name: "Cherry-pick",
      })
    )

    expect(
      await screen.findByText(
        "Le cherry-pick s’est arrêté sur 1 conflit : résolvez-le dans le travail en cours."
      )
    ).toBeInTheDocument()
  })

  it("says what git answered when it failed", async () => {
    const mocks = instantMocks()
    const repository = mocks.world.repository(gitzourite.path)
    const cherryPicker: CherryPicker = {
      cherryPick: () =>
        Promise.reject(
          new GatewayError("failed", { details: "fatal: bad revision" })
        ),
    }
    giveElementsASize()
    renderApp(
      "/",
      {
        repositories: instantRepositories({
          kept: {
            tabs: [known(gitzourite)],
            activePath: gitzourite.path,
            recents: [],
          },
        }),
        integration: { cherryPicker },
      },
      mocks
    )
    const [pick] = await cleanPicks(commitsHeadLacks(repository))
    if (pick === undefined) throw new Error("fixture")
    fireEvent.contextMenu(await rowOf(pick))
    await userEvent.click(
      within(await screen.findByRole("menu")).getByRole("menuitem", {
        name: "Cherry-pick sur develop…",
      })
    )
    await userEvent.click(
      within(await screen.findByRole("dialog")).getByRole("button", {
        name: "Cherry-pick",
      })
    )

    expect(
      await screen.findByText("Git a échoué. Les détails disent pourquoi.")
    ).toBeInTheDocument()
    await userEvent.click(screen.getByRole("button", { name: "Détails" }))
    expect(await screen.findByText("fatal: bad revision")).toBeInTheDocument()
  })

  it("is unavailable while an operation is in progress", async () => {
    const mocks = instantMocks()
    const repository = mocks.world.repository(lanterne.path)
    renderWithRepository(lanterne, mocks)
    const rows = within(await graph()).getAllByRole("option")
    const commit = repository.commits.find(({ sha }) =>
      rows.some((row) => row.textContent.includes(sha.slice(0, 7)))
    )
    if (commit === undefined) throw new Error("fixture")

    fireEvent.contextMenu(await rowOf(commit))

    const entry = within(await screen.findByRole("menu")).getByRole(
      "menuitem",
      { name: "Cherry-pick sur HEAD…" }
    )
    expect(entry).toHaveAttribute("aria-disabled", "true")
    expect(entry).toHaveAccessibleDescription(
      "Un cherry-pick est en cours : continuez-le ou annulez-le d’abord."
    )
  })
})

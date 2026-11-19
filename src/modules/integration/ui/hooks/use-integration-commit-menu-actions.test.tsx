import { fireEvent, screen, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"

import { MOCK_REPOSITORIES } from "@/modules/repositories/infrastructure/mock/mock-machine"
import type { MockGitRepository } from "@/shared/infrastructure/mock/mock-git-world"
import type { MockCommit } from "@/shared/infrastructure/mock/mock-git-types"
import { renderWithRepository } from "@/test/branches"
import { giveElementsASize } from "@/test/history"
import { commitsHeadLacks } from "@/test/integration"
import { instantMocks, renderApp } from "@/test/render-app"
import { instantRepositories, known } from "@/test/repositories"

import type { Reverter } from "../../application/ports/reverter"
import { stopsWhenReverted } from "../../infrastructure/mock/mock-integration"
import { MockReverter } from "../../infrastructure/mock/mock-reverter"

const { gitzourite, lanterne } = MOCK_REPOSITORIES

async function graph(): Promise<HTMLElement> {
  return screen.findByRole("listbox", { name: "Historique des commits" })
}

/** The commits among `commits` the graph shows a row for. */
async function shown(
  commits: readonly MockCommit[]
): Promise<readonly MockCommit[]> {
  const rows = within(await graph()).getAllByRole("option")
  return commits.filter((commit) =>
    rows.some((row) => row.textContent.includes(commit.sha.slice(0, 7)))
  )
}

/** The graph's row of `commit`, which shows its short sha. */
async function rowOf(commit: MockCommit): Promise<HTMLElement> {
  const row = within(await graph())
    .getAllByRole("option")
    .find((candidate) => candidate.textContent.includes(commit.sha.slice(0, 7)))
  if (row === undefined) throw new Error(`fixture: ${commit.subject}`)
  return row
}

/** The commits HEAD holds, newest first. */
function held(repository: MockGitRepository): readonly MockCommit[] {
  const head = repository.headSha ?? ""
  return repository.commits.filter(({ sha }) =>
    repository.isAncestor(sha, head)
  )
}

/** A commit HEAD holds, shown, no merge, whose revert applies cleanly. */
async function cleanRevert(repository: MockGitRepository): Promise<MockCommit> {
  const [commit] = await shown(
    held(repository).filter(
      (candidate) =>
        candidate.parents.length === 1 && !stopsWhenReverted(candidate)
    )
  )
  if (commit === undefined) throw new Error("fixture")
  return commit
}

/** Opens the menu of `commit` alone, and returns its entry `name`. */
async function entryOf(commit: MockCommit, name: string): Promise<HTMLElement> {
  fireEvent.contextMenu(await rowOf(commit))
  return within(await screen.findByRole("menu")).getByRole("menuitem", {
    name,
  })
}

function renderWithReverter(reverter: Reverter, mocks = instantMocks()) {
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
      integration: { reverter },
    },
    mocks
  )
}

describe("Revert in a commit's menu", () => {
  it("reverts the commit at once, says so, and the graph shows the new commit", async () => {
    const mocks = instantMocks()
    const repository = mocks.world.repository(gitzourite.path)
    renderWithRepository(gitzourite, mocks)
    const commit = await cleanRevert(repository)

    await userEvent.click(await entryOf(commit, "Revert ce commit"))

    expect(
      await screen.findByText(
        `Le revert de ${commit.sha.slice(0, 7)} est commité sur develop.`
      )
    ).toBeInTheDocument()
    expect(
      await within(await graph()).findAllByRole("option", {
        name: new RegExp(`Revert "${commit.subject}"`),
      })
    ).toHaveLength(1)
  })

  it("names the first parent a merge commit is reverted against", async () => {
    const mocks = instantMocks()
    const repository = mocks.world.repository(gitzourite.path)
    renderWithRepository(gitzourite, mocks)
    const [merge] = await shown(
      held(repository).filter(({ parents }) => parents.length > 1)
    )
    if (merge === undefined) throw new Error("fixture")

    const entry = await entryOf(
      merge,
      "Revert ce merge (contre son premier parent)"
    )

    expect(entry).not.toHaveAttribute("aria-disabled", "true")
  })

  it("is not offered for several commits, nor is editing a message", async () => {
    const mocks = instantMocks()
    const repository = mocks.world.repository(gitzourite.path)
    renderWithRepository(gitzourite, mocks)
    const [newer, older] = await shown(held(repository))
    if (newer === undefined || older === undefined) throw new Error("fixture")
    await userEvent.click(await rowOf(newer))
    expect(await rowOf(newer)).toHaveAttribute("aria-selected", "true")
    fireEvent.click(await rowOf(older), { metaKey: true })

    fireEvent.contextMenu(await rowOf(older))

    const menu = await screen.findByRole("menu", {
      name: "Actions sur 2 commits",
    })
    expect(
      within(menu).queryByRole("menuitem", { name: /^Revert/ })
    ).not.toBeInTheDocument()
    expect(
      within(menu).queryByRole("menuitem", {
        name: "Modifier le message du commit…",
      })
    ).not.toBeInTheDocument()
  })

  it("says the revert stopped on a conflict, which the banner then shows", async () => {
    const mocks = instantMocks()
    const repository = mocks.world.repository(gitzourite.path)
    const head = repository.headSha
    const [newest] = repository.commits
    const dependencies = repository.commits
      .flatMap(({ files }) => files)
      .find(({ path }) => path === "package.json")
    if (head === null || newest === undefined || dependencies === undefined) {
      throw new Error("fixture")
    }
    // A commit on develop, newest of all, changing the file the mock's
    // reverts stop on.
    const signature = { ...newest.author, date: new Date(Date.UTC(2030, 0, 1)) }
    const bump: MockCommit = {
      sha: "ab".repeat(20),
      parents: [head],
      author: signature,
      committer: signature,
      subject: "Bump the dependencies",
      body: "",
      files: [dependencies],
    }
    repository.addCommit(bump)
    repository.advanceHead(bump.sha)
    renderWithRepository(gitzourite, mocks)

    await userEvent.click(await entryOf(bump, "Revert ce commit"))

    expect(
      await screen.findByText(
        `Le revert de ${bump.sha.slice(0, 7)} s’est arrêté sur 1 conflit : résolvez-le dans le travail en cours.`
      )
    ).toBeInTheDocument()
    expect(await screen.findByText("Revert en cours")).toBeInTheDocument()
  })

  it("says there is nothing to undo for a commit HEAD does not hold", async () => {
    const mocks = instantMocks()
    const repository = mocks.world.repository(gitzourite.path)
    renderWithRepository(gitzourite, mocks)
    const [lacked] = await shown(commitsHeadLacks(repository))
    if (lacked === undefined) throw new Error("fixture")

    await userEvent.click(await entryOf(lacked, "Revert ce commit"))

    expect(
      await screen.findByText(
        `develop ne contient plus aucun changement de ${lacked.sha.slice(0, 7)} : rien à reverter.`
      )
    ).toBeInTheDocument()
  })

  it("reverts once, and says it runs, however often it is chosen while git runs", async () => {
    const mocks = instantMocks()
    const repository = mocks.world.repository(gitzourite.path)
    const real = new MockReverter(mocks.world, mocks.clock)
    let finish: () => void = () => undefined
    const revert = vi.fn<Reverter["revert"]>(
      (path, commit) =>
        new Promise((resolve) => {
          finish = () => {
            resolve(real.revert(path, commit))
          }
        })
    )
    renderWithReverter({ revert }, mocks)
    const commit = await cleanRevert(repository)

    await userEvent.click(await entryOf(commit, "Revert ce commit"))
    const again = await entryOf(commit, "Revert ce commit")

    expect(again).toHaveAttribute("aria-disabled", "true")
    expect(again).toHaveAccessibleDescription("Un revert est déjà en cours.")
    await userEvent.click(again)
    await userEvent.keyboard("{Escape}")
    finish()
    expect(
      await screen.findByText(
        `Le revert de ${commit.sha.slice(0, 7)} est commité sur develop.`
      )
    ).toBeInTheDocument()
    expect(revert).toHaveBeenCalledOnce()
    expect(revert).toHaveBeenCalledWith(gitzourite.path, commit.sha)
  })

  it("is unavailable while an operation is in progress", async () => {
    const mocks = instantMocks()
    const repository = mocks.world.repository(lanterne.path)
    renderWithRepository(lanterne, mocks)
    const [commit] = await shown(
      repository.commits.filter(({ parents }) => parents.length === 1)
    )
    if (commit === undefined) throw new Error("fixture")

    const entry = await entryOf(commit, "Revert ce commit")

    expect(entry).toHaveAttribute("aria-disabled", "true")
    expect(entry).toHaveAccessibleDescription(
      "Un cherry-pick est en cours : continuez-le ou annulez-le d’abord."
    )
  })
})

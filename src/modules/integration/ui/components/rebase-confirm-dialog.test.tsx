import { fireEvent, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"

import { MOCK_REPOSITORIES } from "@/modules/repositories/infrastructure/mock/mock-machine"
import type { KnownRepository } from "@/modules/repositories/domain/repository"
import { MOCK_YOU } from "@/shared/infrastructure/mock/mock-commits"
import type { MockEnvironment } from "@/shared/infrastructure/mock/mock-environment"
import type { MockGitRepository } from "@/shared/infrastructure/mock/mock-git-world"
import type {
  MockCommit,
  MockFile,
} from "@/shared/infrastructure/mock/mock-git-types"
import { renderWithRepository } from "@/test/branches"
import { giveElementsASize } from "@/test/history"
import { commitsHeadLacks } from "@/test/integration"
import { instantMocks, renderApp } from "@/test/render-app"
import { instantRepositories, known } from "@/test/repositories"

import type { HistoryRewriter } from "../../application/ports/history-rewriter"
import { MockHistoryRewriter } from "../../infrastructure/mock/mock-history-rewriter"
import { MOCK_CONFLICTING_FILE } from "../../infrastructure/mock/mock-integration"

const { gitzourite, lanterne, brouillon } = MOCK_REPOSITORIES
const DROP = "Supprimer le commit…"
const MOVE_DOWN = "Descendre le commit"
const SIGNED = new Date(Date.UTC(2030, 0, 1))

async function graph(): Promise<HTMLElement> {
  return screen.findByRole("listbox", { name: "Historique des commits" })
}

/** The graph's row of `commit`, which shows its short sha. */
async function rowOf(commit: MockCommit): Promise<HTMLElement> {
  const list = await graph()
  return waitFor(() => {
    const row = within(list)
      .getAllByRole("option")
      .find((candidate) =>
        candidate.textContent.includes(commit.sha.slice(0, 7))
      )
    if (row === undefined) throw new Error(`fixture: ${commit.subject}`)
    return row
  })
}

/** Opens the menu of `commit` alone, and returns its entry `name`. */
async function entryOf(commit: MockCommit, name: string): Promise<HTMLElement> {
  fireEvent.contextMenu(await rowOf(commit))
  return within(await screen.findByRole("menu")).getByRole("menuitem", {
    name,
  })
}

function short({ sha }: MockCommit): string {
  return sha.slice(0, 7)
}

/** HEAD's commit. */
function headOf(repository: MockGitRepository): MockCommit {
  const head = repository.commit(repository.headSha ?? "")
  if (head === undefined) throw new Error("fixture")
  return head
}

/** A commit on HEAD, the newest of all, changing `files`. */
function commitOnHead(
  repository: MockGitRepository,
  pair: string,
  files: readonly MockFile[]
): MockCommit {
  const signature = { ...MOCK_YOU, date: SIGNED }
  const commit: MockCommit = {
    sha: pair.repeat(20),
    parents: repository.headSha === null ? [] : [repository.headSha],
    author: signature,
    committer: signature,
    subject: `Commit ${pair}`,
    body: "",
    files,
  }
  repository.addCommit(commit)
  repository.advanceHead(commit.sha)
  return commit
}

const DEPENDENCIES: MockFile = {
  status: "modified",
  path: MOCK_CONFLICTING_FILE,
  oldPath: null,
  additions: null,
  deletions: null,
  diff: { kind: "binary" },
}

function renderWithRewriter(
  repository: KnownRepository,
  historyRewriter: HistoryRewriter,
  mocks: MockEnvironment
) {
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
      integration: { historyRewriter },
    },
    mocks
  )
}

describe("Dropping a commit from its menu", () => {
  it("asks to confirm, naming the commit and the branch, then drops it", async () => {
    const mocks = instantMocks()
    const head = headOf(mocks.world.repository(gitzourite.path))
    renderWithRepository(gitzourite, mocks)

    await userEvent.click(await entryOf(head, DROP))
    const dialog = await screen.findByRole("alertdialog", {
      name: `Supprimer ${short(head)} de develop ?`,
    })

    expect(
      within(dialog).getByText(new RegExp(`« ${head.subject} »`))
    ).toBeInTheDocument()
    expect(within(dialog).queryByText(/force push/)).not.toBeInTheDocument()
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Supprimer le commit" })
    )
    expect(
      await screen.findByText(`${short(head)} est supprimé de develop.`)
    ).toBeInTheDocument()
    await waitFor(() => {
      expect(
        within(screen.getByRole("listbox", { name: "Historique des commits" }))
          .queryAllByRole("option")
          .some((row) => row.textContent.includes(short(head)))
      ).toBe(false)
    })
  })

  it("changes nothing when the confirmation is cancelled", async () => {
    const mocks = instantMocks()
    const repository = mocks.world.repository(gitzourite.path)
    const head = headOf(repository)
    renderWithRepository(gitzourite, mocks)

    await userEvent.click(await entryOf(head, DROP))
    const dialog = await screen.findByRole("alertdialog")
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Annuler" })
    )

    await waitFor(() => {
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument()
    })
    expect(repository.headSha).toBe(head.sha)
  })

  it("stops on a conflict, says so, and the banner shows the rebase", async () => {
    const mocks = instantMocks()
    const repository = mocks.world.repository(gitzourite.path)
    const first = commitOnHead(repository, "c3", [DEPENDENCIES])
    commitOnHead(repository, "d4", [DEPENDENCIES])
    renderWithRepository(gitzourite, mocks)

    await userEvent.click(await entryOf(first, DROP))
    await userEvent.click(
      within(await screen.findByRole("alertdialog")).getByRole("button", {
        name: "Supprimer le commit",
      })
    )

    expect(
      await screen.findByText(
        `La suppression de ${short(first)} s’est arrêtée sur 1 conflit : résolvez-le, puis continuez le rebase.`
      )
    ).toBeInTheDocument()
    expect(await screen.findByText("Rebase en cours")).toBeInTheDocument()
  })

  it("says why a commit off the branch cannot be dropped, with no dialog", async () => {
    const mocks = instantMocks()
    const repository = mocks.world.repository(gitzourite.path)
    renderWithRepository(gitzourite, mocks)
    const list = await graph()
    const lacked = await waitFor(() => {
      const rows = within(list).getAllByRole("option")
      const commit = commitsHeadLacks(repository).find((candidate) =>
        rows.some((row) => row.textContent.includes(short(candidate)))
      )
      if (commit === undefined) throw new Error("fixture")
      return commit
    })

    await userEvent.click(await entryOf(lacked, DROP))

    expect(
      await screen.findByText(
        `${short(lacked)} n’est pas sur la lignée de commits de develop : seuls ceux-là se suppriment ou se déplacent.`
      )
    ).toBeInTheDocument()
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument()
  })

  it("is unavailable on a merge commit", async () => {
    const mocks = instantMocks()
    const repository = mocks.world.repository(gitzourite.path)
    const merge = repository.commits.find(
      ({ sha, parents }) =>
        parents.length > 1 &&
        repository.isAncestor(sha, repository.headSha ?? "")
    )
    if (merge === undefined) throw new Error("fixture")
    renderWithRepository(gitzourite, mocks)

    const entry = await entryOf(merge, DROP)

    expect(entry).toHaveAttribute("aria-disabled", "true")
    expect(entry).toHaveAccessibleDescription(
      "Un commit de merge ne se supprime ni ne se déplace ici."
    )
  })

  it("is unavailable while HEAD is detached", async () => {
    const mocks = instantMocks()
    const { commits } = mocks.world.repository(lanterne.path)
    renderWithRepository(lanterne, mocks)
    const list = await graph()
    const shown = await waitFor(() => {
      const rows = within(list).getAllByRole("option")
      const commit = commits.find((candidate) =>
        rows.some((row) => row.textContent.includes(short(candidate)))
      )
      if (commit === undefined) throw new Error("fixture")
      return commit
    })

    const entry = await entryOf(shown, MOVE_DOWN)

    expect(entry).toHaveAttribute("aria-disabled", "true")
    expect(entry).toHaveAccessibleDescription(
      "HEAD est détachée : faites un checkout d’une branche pour modifier ses commits."
    )
  })
})

describe("Moving a commit down from its menu", () => {
  it("moves a commit no remote holds at once, and says so", async () => {
    const mocks = instantMocks()
    const repository = mocks.world.repository(gitzourite.path)
    const head = headOf(repository)
    const parent = repository.commit(head.parents[0] ?? "")
    if (parent === undefined) throw new Error("fixture")
    renderWithRepository(gitzourite, mocks)

    await userEvent.click(await entryOf(head, MOVE_DOWN))

    expect(
      await screen.findByText(`${short(head)} est descendu sur develop.`)
    ).toBeInTheDocument()
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument()
    expect(headOf(repository).subject).toBe(parent.subject)
  })

  it("confirms the move of a pushed commit, warning of the force push", async () => {
    const mocks = instantMocks()
    const repository = mocks.world.repository(gitzourite.path)
    const head = headOf(repository)
    // As after a push of develop.
    repository.setRemoteBranch({
      remote: "origin",
      name: "develop",
      tip: head.sha,
    })
    renderWithRepository(gitzourite, mocks)

    await userEvent.click(await entryOf(head, MOVE_DOWN))
    const dialog = await screen.findByRole("alertdialog", {
      name: `Descendre ${short(head)} sur develop ?`,
    })

    expect(
      within(dialog).getByText(
        "Une branche distante contient ce commit : publier develop réécrite demandera un force push (avec lease), et qui a déjà le commit le garde."
      )
    ).toBeInTheDocument()
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Descendre le commit" })
    )
    expect(
      await screen.findByText(`${short(head)} est descendu sur develop.`)
    ).toBeInTheDocument()
  })

  it("is unavailable on the root commit, and refused on the commit just above it", async () => {
    const mocks = instantMocks()
    const repository = mocks.world.repository(brouillon.path)
    const root = commitOnHead(repository, "a1", [])
    const aboveRoot = commitOnHead(repository, "b2", [])
    renderWithRepository(brouillon, mocks)

    const rootEntry = await entryOf(root, MOVE_DOWN)
    expect(rootEntry).toHaveAttribute("aria-disabled", "true")
    expect(rootEntry).toHaveAccessibleDescription(
      "Le commit racine n’a rien en dessous : il ne se supprime ni ne se déplace."
    )
    await userEvent.keyboard("{Escape}")
    await userEvent.click(await entryOf(aboveRoot, MOVE_DOWN))

    expect(
      await screen.findByText(
        `${short(aboveRoot)} est le commit racine, ou repose dessus : il ne resterait rien en dessous.`
      )
    ).toBeInTheDocument()
  })

  it("moves once, and says it runs, however often it is chosen while git runs", async () => {
    const mocks = instantMocks()
    const head = headOf(mocks.world.repository(gitzourite.path))
    const real = new MockHistoryRewriter(mocks.world, mocks.clock)
    let finish: () => void = () => undefined
    const moveDown = vi.fn<HistoryRewriter["moveDown"]>(
      (path, request) =>
        new Promise((resolve) => {
          finish = () => {
            resolve(real.moveDown(path, request))
          }
        })
    )
    renderWithRewriter(
      gitzourite,
      {
        rewriteTarget: (path, commit) => real.rewriteTarget(path, commit),
        reword: (path, request) => real.reword(path, request),
        drop: (path, request) => real.drop(path, request),
        moveDown,
      },
      mocks
    )

    await userEvent.click(await entryOf(head, MOVE_DOWN))
    await waitFor(() => {
      expect(moveDown).toHaveBeenCalledOnce()
    })
    const again = await entryOf(head, MOVE_DOWN)

    expect(again).toHaveAttribute("aria-disabled", "true")
    expect(again).toHaveAccessibleDescription(
      "La suppression ou le déplacement d’un commit n’est pas terminé."
    )
    await userEvent.click(again)
    await userEvent.keyboard("{Escape}")
    finish()
    expect(
      await screen.findByText(`${short(head)} est descendu sur develop.`)
    ).toBeInTheDocument()
    expect(moveDown).toHaveBeenCalledOnce()
    expect(moveDown).toHaveBeenCalledWith(gitzourite.path, {
      branch: "develop",
      commit: head.sha,
    })
  })
})

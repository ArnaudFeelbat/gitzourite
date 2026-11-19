import { fireEvent, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"

import { MOCK_REPOSITORIES } from "@/modules/repositories/infrastructure/mock/mock-machine"
import type { KnownRepository } from "@/modules/repositories/domain/repository"
import { GatewayError } from "@/shared/application"
import type { MockGitRepository } from "@/shared/infrastructure/mock/mock-git-world"
import type { MockCommit } from "@/shared/infrastructure/mock/mock-git-types"
import { renderWithRepository } from "@/test/branches"
import { giveElementsASize } from "@/test/history"
import { instantMocks, renderApp } from "@/test/render-app"
import { instantRepositories, known } from "@/test/repositories"
import type { MockEnvironment } from "@/shared/infrastructure/mock/mock-environment"

import type { HistoryRewriter } from "../../application/ports/history-rewriter"
import { MockHistoryRewriter } from "../../infrastructure/mock/mock-history-rewriter"

const { gitzourite, lanterne } = MOCK_REPOSITORIES
const ENTRY = "Modifier le message du commit…"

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

/** Opens the menu of `commit` alone, and returns its reword entry. */
async function entryOf(commit: MockCommit): Promise<HTMLElement> {
  fireEvent.contextMenu(await rowOf(commit))
  return within(await screen.findByRole("menu")).getByRole("menuitem", {
    name: ENTRY,
  })
}

/** HEAD's first-parent line, HEAD first. */
function firstParentLine(repository: MockGitRepository): readonly MockCommit[] {
  const line: MockCommit[] = []
  for (
    let commit = repository.commit(repository.headSha ?? "");
    commit !== undefined;
    commit = repository.commit(commit.parents[0] ?? "")
  ) {
    line.push(commit)
  }
  return line
}

function at<Value>(values: readonly Value[], index: number): Value {
  const value = values[index]
  if (value === undefined) throw new Error("fixture")
  return value
}

/** Opens the reword dialog of `commit` from its menu. */
async function openOn(commit: MockCommit): Promise<HTMLElement> {
  await userEvent.click(await entryOf(commit))
  return screen.findByRole("dialog", {
    name: `Modifier le message de ${commit.sha.slice(0, 7)}`,
  })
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

describe("Editing a commit's message from its menu", () => {
  it("edits HEAD's message, says so, and the graph shows it", async () => {
    const mocks = instantMocks()
    const head = at(firstParentLine(mocks.world.repository(gitzourite.path)), 0)
    renderWithRepository(gitzourite, mocks)

    const dialog = await openOn(head)
    const summary = await within(dialog).findByRole("textbox", {
      name: "Résumé",
    })
    const save = within(dialog).getByRole("button", {
      name: "Enregistrer le message",
    })

    expect(summary).toHaveValue(head.subject)
    expect(
      within(dialog).getByRole("textbox", { name: "Description" })
    ).toHaveValue(head.body)
    expect(save).toHaveAttribute("aria-disabled", "true")
    expect(save).toHaveAccessibleDescription(
      "Modifiez le message pour l’enregistrer."
    )
    await userEvent.clear(summary)
    expect(save).toHaveAccessibleDescription("Indiquez un résumé.")
    await userEvent.type(summary, "Read the refs once per tab")
    await userEvent.click(save)

    expect(
      await screen.findByText(
        `Le message de ${head.sha.slice(0, 7)} est modifié sur develop.`
      )
    ).toBeInTheDocument()
    expect(
      await within(await graph()).findAllByRole("option", {
        name: /Read the refs once per tab/,
      })
    ).toHaveLength(1)
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
    })
  })

  it("warns that a commit a remote branch holds will need a force push", async () => {
    const mocks = instantMocks()
    const repository = mocks.world.repository(gitzourite.path)
    const head = at(firstParentLine(repository), 0)
    // As after a push of develop.
    repository.setRemoteBranch({
      remote: "origin",
      name: "develop",
      tip: head.sha,
    })
    renderWithRepository(gitzourite, mocks)

    const dialog = await openOn(head)

    expect(
      await within(dialog).findByText(
        "Une branche distante contient ce commit : publier le nouveau message demandera un force push de develop (avec lease), et qui a déjà l’ancien commit le garde."
      )
    ).toBeInTheDocument()
  })

  it("says why a commit behind a merge cannot be edited", async () => {
    const mocks = instantMocks()
    const line = firstParentLine(mocks.world.repository(gitzourite.path))
    const behindMerge = at(
      line,
      line.findIndex(({ parents }) => parents.length > 1) + 1
    )
    renderWithRepository(gitzourite, mocks)

    const dialog = await openOn(behindMerge)

    expect(
      await within(dialog).findByText(
        `Un merge se trouve entre ${behindMerge.sha.slice(0, 7)} et le dernier commit de develop : modifier à travers un merge n’est pas pris en charge.`
      )
    ).toBeInTheDocument()
    expect(
      within(dialog).queryByRole("textbox", { name: "Résumé" })
    ).not.toBeInTheDocument()
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Fermer" })
    )
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
    })
  })

  it("is unavailable on a merge commit", async () => {
    const mocks = instantMocks()
    const line = firstParentLine(mocks.world.repository(gitzourite.path))
    const merge = at(
      line,
      line.findIndex(({ parents }) => parents.length > 1)
    )
    renderWithRepository(gitzourite, mocks)

    const entry = await entryOf(merge)

    expect(entry).toHaveAttribute("aria-disabled", "true")
    expect(entry).toHaveAccessibleDescription(
      "Le message d’un commit de merge ne se modifie pas ici."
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
        rows.some((row) => row.textContent.includes(candidate.sha.slice(0, 7)))
      )
      if (commit === undefined) throw new Error("fixture")
      return commit
    })

    const entry = await entryOf(shown)

    expect(entry).toHaveAttribute("aria-disabled", "true")
    expect(entry).toHaveAccessibleDescription(
      "HEAD est détachée : faites un checkout d’une branche pour modifier ses commits."
    )
  })

  it("saves once, and says it runs, however often Save is pressed", async () => {
    const mocks = instantMocks()
    const head = at(firstParentLine(mocks.world.repository(gitzourite.path)), 0)
    const real = new MockHistoryRewriter(mocks.world, mocks.clock)
    let finish: () => void = () => undefined
    const reword = vi.fn<HistoryRewriter["reword"]>(
      (path, request) =>
        new Promise((resolve) => {
          finish = () => {
            resolve(real.reword(path, request))
          }
        })
    )
    renderWithRewriter(
      gitzourite,
      {
        rewriteTarget: (path, commit) => real.rewriteTarget(path, commit),
        reword,
        drop: (path, request) => real.drop(path, request),
        moveDown: (path, request) => real.moveDown(path, request),
      },
      mocks
    )

    const dialog = await openOn(head)
    const summary = await within(dialog).findByRole("textbox", {
      name: "Résumé",
    })
    await userEvent.type(summary, " again")
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Enregistrer le message" })
    )
    const running = within(dialog).getByRole("button", {
      name: "Enregistrement…",
    })

    expect(running).toHaveAttribute("aria-disabled", "true")
    await userEvent.click(running)
    await userEvent.keyboard("{Escape}")
    expect(screen.getByRole("dialog")).toBeInTheDocument()
    finish()
    expect(
      await screen.findByText(
        `Le message de ${head.sha.slice(0, 7)} est modifié sur develop.`
      )
    ).toBeInTheDocument()
    expect(reword).toHaveBeenCalledOnce()
    expect(reword).toHaveBeenCalledWith(gitzourite.path, {
      branch: "develop",
      commit: head.sha,
      message: { summary: `${head.subject} again`, description: head.body },
    })
  })

  it("offers to read the commit again when it could not be read", async () => {
    const mocks = instantMocks()
    const head = at(firstParentLine(mocks.world.repository(gitzourite.path)), 0)
    const real = new MockHistoryRewriter(mocks.world, mocks.clock)
    const rewriteTarget = vi
      .fn<HistoryRewriter["rewriteTarget"]>()
      .mockRejectedValueOnce(
        new GatewayError("failed", { details: "fatal: x" })
      )
      .mockImplementation((path, commit) => real.rewriteTarget(path, commit))
    renderWithRewriter(
      gitzourite,
      {
        rewriteTarget,
        reword: (path, request) => real.reword(path, request),
        drop: (path, request) => real.drop(path, request),
        moveDown: (path, request) => real.moveDown(path, request),
      },
      mocks
    )

    const dialog = await openOn(head)
    await userEvent.click(
      await within(dialog).findByRole("button", { name: "Réessayer" })
    )

    expect(
      await within(dialog).findByRole("textbox", { name: "Résumé" })
    ).toHaveValue(head.subject)
    expect(rewriteTarget).toHaveBeenCalledTimes(2)
  })
})

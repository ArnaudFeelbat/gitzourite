import { fireEvent, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it } from "vitest"

import { parseBranchName } from "@/shared/domain"
import type { MockGitRepository } from "@/shared/infrastructure/mock/mock-git-world"
import type { MockCommit } from "@/shared/infrastructure/mock/mock-git-types"
import { giveElementsASize } from "@/test/history"
import { instantMocks, renderApp } from "@/test/render-app"
import { instantRepositories, known } from "@/test/repositories"

import type { Worktrees } from "../../application/ports/worktrees"
import { parseRepositoryPath } from "../../domain/path"
import type { Worktree } from "../../domain/worktree"
import { MOCK_REPOSITORIES } from "../../infrastructure/mock/mock-machine"

const { gitzourite } = MOCK_REPOSITORIES

async function graph(): Promise<HTMLElement> {
  return screen.findByRole("listbox", { name: "Historique des commits" })
}

/** The graph's row of `commit`, which shows its short sha, once loaded. */
async function rowOf(commit: MockCommit): Promise<HTMLElement> {
  const list = await graph()
  return waitFor(() => {
    const row = within(list)
      .getAllByRole("option")
      .find((candidate) =>
        candidate.textContent.includes(commit.sha.slice(0, 7))
      )
    if (row === undefined) throw new Error(`no row yet: ${commit.subject}`)
    return row
  })
}

/** HEAD's commit, and the one below it, on HEAD's line. */
function headAndBelow(repository: MockGitRepository): {
  readonly head: MockCommit
  readonly below: MockCommit
} {
  const head = repository.commits.find(({ sha }) => sha === repository.headSha)
  const below = repository.commits.find(({ sha }) => sha === head?.parents[0])
  if (head === undefined || below === undefined) throw new Error("fixture")
  return { head, below }
}

/** Opens the worktree submenu of `commit` alone, with the keyboard. */
async function worktreeMenuOf(commit: MockCommit): Promise<HTMLElement> {
  fireEvent.contextMenu(await rowOf(commit))
  const menu = await screen.findByRole("menu", {
    name: `Actions sur le commit ${commit.sha.slice(0, 7)}`,
  })
  const trigger = within(menu).getByRole("menuitem", {
    name: "Créer un worktree depuis",
  })
  trigger.focus()
  await userEvent.keyboard("{ArrowRight}")
  return screen.findByRole("menu", { name: "Créer un worktree depuis" })
}

function entries(menu: HTMLElement): readonly (string | null)[] {
  return within(menu)
    .getAllByRole("menuitem")
    .map((item) => item.getAttribute("aria-label"))
}

/**
 * Work trees that list `listed`, and add or remove none: the menu only
 * reads them.
 */
function listing(listed: readonly Worktree[]): Worktrees {
  return {
    list: () => Promise.resolve(listed),
    add: () => Promise.reject(new Error("The menu adds no work tree")),
    remove: () => Promise.reject(new Error("The menu removes no work tree")),
  }
}

function setUp(listed: readonly Worktree[] | null = null) {
  const mocks = instantMocks()
  const repository = mocks.world.repository(gitzourite.path)
  const { head, below } = headAndBelow(repository)
  repository.setLocalBranch({ name: "feat/a", tip: below.sha, upstream: null })
  repository.setLocalBranch({ name: "feat/b", tip: below.sha, upstream: null })
  giveElementsASize()
  renderApp(
    "/",
    {
      repositories: {
        ...instantRepositories({
          kept: {
            tabs: [known(gitzourite)],
            activePath: gitzourite.path,
            recents: [],
          },
        }),
        ...(listed === null ? {} : { worktrees: listing(listed) }),
      },
    },
    mocks
  )
  return { repository, head, below }
}

describe("The worktree entries in a commit's menu", () => {
  it("come after the commit's branches, before its own entries", async () => {
    const { below } = setUp()

    fireEvent.contextMenu(await rowOf(below))
    const menu = await screen.findByRole("menu", {
      name: `Actions sur le commit ${below.sha.slice(0, 7)}`,
    })

    const items = entries(menu)
    const worktree = items.indexOf("Créer un worktree depuis")
    expect(items.slice(0, 2)).toEqual(["feat/a", "feat/b"])
    expect(items[worktree + 1]).toBe("Créer une branche ici…")
  })

  it("offer the commit detached, each branch on it, and a new branch", async () => {
    const { below } = setUp()

    const submenu = await worktreeMenuOf(below)

    expect(entries(submenu)).toEqual([
      "Ce commit (HEAD détachée)",
      "feat/a",
      "feat/b",
      "Nouvelle branche ici…",
    ])
    expect(
      within(submenu).getByRole("menuitem", { name: "feat/a" })
    ).not.toHaveAttribute("aria-disabled", "true")
  })

  it("disable the branch checked out here, saying so", async () => {
    const { head, repository } = setUp()
    const branch = repository.head.kind === "branch" ? repository.head.name : ""

    const entry = within(await worktreeMenuOf(head)).getByRole("menuitem", {
      name: branch,
    })

    expect(entry).toHaveAttribute("aria-disabled", "true")
    expect(entry).toHaveAccessibleDescription("Déjà checkout ici")
  })

  it("disable a branch checked out in another worktree, naming it", async () => {
    const elsewhere = parseRepositoryPath("/Users/vous/Projets/gitzourite-a")
    const held = parseBranchName("feat/a")
    if (elsewhere === null || held === null) throw new Error("fixture")
    const { below } = setUp([
      { path: gitzourite.path, branch: null },
      { path: elsewhere, branch: held },
    ])

    const submenu = await worktreeMenuOf(below)

    await waitFor(() => {
      expect(
        within(submenu).getByRole("menuitem", { name: "feat/a" })
      ).toHaveAttribute("aria-disabled", "true")
    })
    expect(
      within(submenu).getByRole("menuitem", { name: "feat/a" })
    ).toHaveAccessibleDescription(
      "Déjà checkout dans /Users/vous/Projets/gitzourite-a"
    )
    expect(
      within(submenu).getByRole("menuitem", { name: "feat/b" })
    ).not.toHaveAttribute("aria-disabled", "true")
  })

  it("are not offered for several commits", async () => {
    const { head, below } = setUp()
    await userEvent.click(await rowOf(head))
    fireEvent.click(await rowOf(below), { metaKey: true })

    fireEvent.contextMenu(await rowOf(below))
    const menu = await screen.findByRole("menu")

    expect(
      within(menu).queryByRole("menuitem", { name: "Créer un worktree depuis" })
    ).not.toBeInTheDocument()
  })
})

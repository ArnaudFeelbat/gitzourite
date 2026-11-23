import { fireEvent, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it } from "vitest"

import { MOCK_REPOSITORIES } from "@/modules/repositories/infrastructure/mock/mock-machine"
import type { MockGitRepository } from "@/shared/infrastructure/mock/mock-git-world"
import type { MockCommit } from "@/shared/infrastructure/mock/mock-git-types"
import { renderWithRepository } from "@/test/branches"
import { instantMocks } from "@/test/render-app"

const { gitzourite } = MOCK_REPOSITORIES

/** The graph's row of `commit`, which shows its short sha, once loaded. */
async function rowOf(commit: MockCommit): Promise<HTMLElement> {
  const list = await screen.findByRole("listbox", {
    name: "Historique des commits",
  })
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

/** Opens the menu of `commit` alone with a right click on its row. */
async function menuOf(commit: MockCommit): Promise<HTMLElement> {
  fireEvent.contextMenu(await rowOf(commit))
  return screen.findByRole("menu", {
    name: `Actions sur le commit ${commit.sha.slice(0, 7)}`,
  })
}

/** The names of the items listed directly in `menu`, in order. */
function itemsOf(menu: HTMLElement): readonly (string | null)[] {
  return within(menu)
    .getAllByRole("menuitem")
    .map((item) => item.getAttribute("aria-label"))
}

/** HEAD's commits, newest first: the graph shows them first. */
function headLine(repository: MockGitRepository): readonly MockCommit[] {
  const reachable = repository.reachableFrom(
    repository.headSha === null ? [] : [repository.headSha]
  )
  return repository.commits.filter(({ sha }) => reachable.has(sha))
}

/** Commits of HEAD's line, older than HEAD, that no branch points at. */
function bareCommits(repository: MockGitRepository): readonly MockCommit[] {
  const tips = new Set(
    [...repository.localBranches, ...repository.remoteBranches].map(
      ({ tip }) => tip
    )
  )
  return headLine(repository)
    .slice(1)
    .filter(({ sha }) => !tips.has(sha))
}

function setUp() {
  const mocks = instantMocks()
  const repository = mocks.world.repository(gitzourite.path)
  const [newer, commit] = bareCommits(repository)
  if (newer === undefined || commit === undefined) throw new Error("fixture")
  return { mocks, repository, commit, newer }
}

/** feat/x at `tip`, tracking origin/feat/x, which is at `remoteTip`. */
function trackedBranch(
  repository: MockGitRepository,
  tip: string,
  remoteTip: string = tip
): void {
  repository.setLocalBranch({
    name: "feat/x",
    tip,
    upstream: { remote: "origin", name: "feat/x" },
  })
  const remote = { remote: "origin", name: "feat/x", tip: remoteTip }
  repository.setRemoteBranch(remote)
  repository.setRemoteServerBranch(remote)
}

describe("The entries of a commit's branches in its menu", () => {
  it("lists one branch and the remote branch it tracks in the menu itself, under its name", async () => {
    const { mocks, repository, commit } = setUp()
    trackedBranch(repository, commit.sha)
    renderWithRepository(gitzourite, mocks)

    const menu = await menuOf(commit)

    const group = within(menu).getByRole("group", { name: "feat/x" })
    expect(itemsOf(group)).toEqual([
      "Merger feat/x dans develop…",
      "Puller origin/feat/x dans feat/x (fast-forward uniquement)",
      "Push",
      "Définir l’upstream…",
      "Checkout",
      "Renommer…",
      "Supprimer…",
      "Supprimer origin/feat/x…",
      "Supprimer feat/x et origin/feat/x…",
      "Copier le nom",
    ])
    // The commit's own entries follow, after a separator.
    expect(itemsOf(menu).slice(10, 13)).toEqual([
      "Créer un worktree depuis",
      "Créer une branche ici…",
      "Checkout ce commit",
    ])
    expect(
      within(menu).queryByRole("menuitem", { name: "origin/feat/x" })
    ).not.toBeInTheDocument()
  })

  it("gives each branch its own submenu when several point at the commit", async () => {
    const { mocks, repository, commit } = setUp()
    trackedBranch(repository, commit.sha)
    repository.setLocalBranch({
      name: "feat/y",
      tip: commit.sha,
      upstream: null,
    })
    repository.setRemoteBranch({
      remote: "origin",
      name: "hotfix",
      tip: commit.sha,
    })
    renderWithRepository(gitzourite, mocks)

    const menu = await menuOf(commit)
    expect(itemsOf(menu).slice(0, 3)).toEqual([
      "feat/x",
      "feat/y",
      "origin/hotfix",
    ])
    const trigger = within(menu).getByRole("menuitem", { name: "feat/y" })
    trigger.focus()
    await userEvent.keyboard("{ArrowRight}")
    const submenu = await screen.findByRole("menu", { name: "feat/y" })

    expect(itemsOf(submenu)).toEqual([
      "Merger feat/y dans develop…",
      "Push",
      "Définir l’upstream…",
      "Checkout",
      "Renommer…",
      "Supprimer…",
      "Copier le nom",
    ])
    await userEvent.click(
      within(submenu).getByRole("menuitem", { name: "Renommer…" })
    )
    const dialog = await screen.findByRole("dialog")
    expect(within(dialog).getByRole("textbox")).toHaveValue("feat/y")
  })

  it("offers to check out or delete a remote branch no local branch there tracks", async () => {
    const { mocks, repository, commit } = setUp()
    const hotfix = { remote: "origin", name: "hotfix", tip: commit.sha }
    repository.setRemoteBranch(hotfix)
    repository.setRemoteServerBranch(hotfix)
    renderWithRepository(gitzourite, mocks)

    const group = within(await menuOf(commit)).getByRole("group", {
      name: "origin/hotfix",
    })
    expect(itemsOf(group)).toEqual([
      "Merger origin/hotfix dans develop…",
      "Puller origin/hotfix dans develop…",
      "Checkout",
      "Supprimer origin/hotfix…",
      "Copier le nom",
    ])
    await userEvent.click(
      within(group).getByRole("menuitem", { name: "Checkout" })
    )

    expect(
      await screen.findByText(
        "hotfix créée depuis origin/hotfix et checkoutée."
      )
    ).toBeVisible()
    expect(repository.localBranch("hotfix")?.tip).toBe(commit.sha)
    expect(repository.head).toEqual({ kind: "branch", name: "hotfix" })
  })

  it("asks before deleting the remote branch, naming it", async () => {
    const { mocks, repository, commit } = setUp()
    trackedBranch(repository, commit.sha)
    renderWithRepository(gitzourite, mocks)

    await userEvent.click(
      within(await menuOf(commit)).getByRole("menuitem", {
        name: "Supprimer origin/feat/x…",
      })
    )

    const dialog = await screen.findByRole("alertdialog")
    expect(dialog).toHaveTextContent("origin/feat/x")
  })

  it("asks before deleting both branches, naming both", async () => {
    const { mocks, repository, commit } = setUp()
    trackedBranch(repository, commit.sha)
    renderWithRepository(gitzourite, mocks)

    await userEvent.click(
      within(await menuOf(commit)).getByRole("menuitem", {
        name: "Supprimer feat/x et origin/feat/x…",
      })
    )

    const dialog = await screen.findByRole("alertdialog")
    expect(dialog).toHaveTextContent("feat/x")
    expect(dialog).toHaveTextContent("origin/feat/x")
  })

  it("pushes the branch", async () => {
    const { mocks, repository, commit } = setUp()
    repository.setLocalBranch({
      name: "feat/x",
      tip: commit.sha,
      upstream: null,
    })
    renderWithRepository(gitzourite, mocks)

    await userEvent.click(
      within(await menuOf(commit)).getByRole("menuitem", { name: "Push" })
    )

    expect(
      await screen.findByText(
        "feat/x poussée vers origin/feat/x, désormais suivie."
      )
    ).toBeVisible()
  })

  it("fast-forwards a branch not checked out to the remote branch it tracks", async () => {
    const { mocks, repository, commit, newer } = setUp()
    trackedBranch(repository, commit.sha, newer.sha)
    renderWithRepository(gitzourite, mocks)

    await userEvent.click(
      within(await menuOf(commit)).getByRole("menuitem", {
        name: "Puller origin/feat/x dans feat/x (fast-forward uniquement)",
      })
    )

    await waitFor(() => {
      expect(repository.localBranch("feat/x")?.tip).toBe(newer.sha)
    })
  })

  it("checks the branch out, and not the one checked out already", async () => {
    const { mocks, repository, commit } = setUp()
    trackedBranch(repository, commit.sha)
    const [head] = headLine(repository)
    if (head === undefined) throw new Error("fixture")
    renderWithRepository(gitzourite, mocks)

    const current = within(
      within(await menuOf(head)).getByRole("group", { name: "develop" })
    ).getByRole("menuitem", { name: "Checkout" })
    expect(current).toHaveAttribute("aria-disabled", "true")
    expect(current).toHaveAccessibleDescription("Déjà la branche courante.")
    await userEvent.keyboard("{Escape}")

    await userEvent.click(
      within(await menuOf(commit)).getByRole("menuitem", { name: "Checkout" })
    )

    await waitFor(() => {
      expect(repository.head).toEqual({ kind: "branch", name: "feat/x" })
    })
  })

  it("are not offered for several commits", async () => {
    const { mocks, repository, commit, newer } = setUp()
    trackedBranch(repository, commit.sha)
    renderWithRepository(gitzourite, mocks)
    await userEvent.click(await rowOf(newer))
    fireEvent.click(await rowOf(commit), { metaKey: true })

    fireEvent.contextMenu(await rowOf(commit))

    const menu = await screen.findByRole("menu", {
      name: "Actions sur 2 commits",
    })
    expect(
      within(menu).queryByRole("group", { name: "feat/x" })
    ).not.toBeInTheDocument()
    expect(
      within(menu).queryByRole("menuitem", { name: "Push" })
    ).not.toBeInTheDocument()
  })
})

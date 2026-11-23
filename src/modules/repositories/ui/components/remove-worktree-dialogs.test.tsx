import { fireEvent, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it } from "vitest"

import type { MockEnvironment } from "@/shared/infrastructure/mock/mock-environment"
import { giveElementsASize } from "@/test/history"
import { instantMocks, renderApp } from "@/test/render-app"
import {
  instantRepositories,
  known,
  withLinkedWorktree,
} from "@/test/repositories"

import { parseRepositoryPath } from "../../domain/path"
import { MOCK_REPOSITORIES } from "../../infrastructure/mock/mock-machine"

const { gitzourite } = MOCK_REPOSITORIES
const WORKTREE = "/Users/vous/Projets/gitzourite-revue"
const BRANCH = "fix/onglets"

interface SetUpOptions {
  /** The work tree is open in a tab too, behind gitzourite's. */
  readonly tabOpen?: boolean
  /** The work tree holds an untracked file, which git will not drop. */
  readonly dirty?: boolean
}

/** gitzourite shown, with fix/onglets checked out in a linked work tree. */
async function setUp({
  tabOpen = false,
  dirty = false,
}: SetUpOptions = {}): Promise<MockEnvironment> {
  const mocks = instantMocks()
  const linked = await withLinkedWorktree(mocks, {
    repository: gitzourite,
    worktree: WORKTREE,
    branch: BRANCH,
  })
  if (dirty) {
    mocks.world.repository(WORKTREE).workTree.write({
      status: "untracked",
      path: "notes.txt",
      oldPath: null,
      diff: { kind: "text", hunks: [], truncated: false },
    })
  }
  const worktreePath = parseRepositoryPath(WORKTREE)
  if (worktreePath === null) throw new Error("fixture")
  const worktreeTab = { path: worktreePath, name: "gitzourite-revue" }
  giveElementsASize()
  renderApp(
    "/",
    {
      repositories: {
        ...instantRepositories({
          kept: {
            tabs: tabOpen
              ? [known(gitzourite), worktreeTab]
              : [known(gitzourite)],
            activePath: gitzourite.path,
            recents: [],
          },
        }),
        ...linked,
      },
    },
    mocks
  )
  return mocks
}

/** Asks, from the branch's menu in the sidebar, to remove its work tree. */
async function askToRemove(): Promise<HTMLElement> {
  fireEvent.contextMenu(
    await within(
      await screen.findByRole("tree", { name: "Branches" })
    ).findByRole("treeitem", { name: new RegExp(`^${BRANCH}`) })
  )
  await userEvent.click(
    await screen.findByRole("menuitem", { name: "Supprimer ce worktree…" })
  )
  return screen.findByRole("alertdialog", {
    name: `Supprimer le worktree ${WORKTREE} ?`,
  })
}

describe("RemoveWorktreeDialogs", () => {
  it("removes a clean work tree once confirmed, and keeps its branch", async () => {
    const mocks = await setUp()

    const confirm = await askToRemove()
    expect(confirm).toHaveAccessibleDescription(
      `Son dossier est supprimé du disque. La branche ${BRANCH} est conservée.`
    )
    await userEvent.click(
      within(confirm).getByRole("button", { name: "Supprimer" })
    )

    expect(
      await screen.findByText(`Worktree ${WORKTREE} supprimé.`)
    ).toBeInTheDocument()
    expect(
      mocks.world.linkedWorktreeHolding(gitzourite.path, BRANCH)
    ).toBeNull()
    expect(
      mocks.world.repository(gitzourite.path).localBranch(BRANCH)
    ).toBeDefined()
    // Listed no more: the branch is held nowhere else, and may be deleted.
    fireEvent.contextMenu(
      await within(
        await screen.findByRole("tree", { name: "Branches" })
      ).findByRole("treeitem", { name: new RegExp(`^${BRANCH}`) })
    )
    await waitFor(() => {
      expect(
        screen.getByRole("menuitem", { name: "Supprimer…" })
      ).not.toHaveAttribute("aria-disabled", "true")
    })
    expect(
      screen.queryByRole("menuitem", { name: "Supprimer ce worktree…" })
    ).not.toBeInTheDocument()
  })

  it("closes the work tree's tab when it is open", async () => {
    await setUp({ tabOpen: true })
    expect(
      await screen.findByRole("tab", { name: "gitzourite-revue" })
    ).toBeInTheDocument()

    await userEvent.click(
      within(await askToRemove()).getByRole("button", { name: "Supprimer" })
    )

    await waitFor(() => {
      expect(
        screen.queryByRole("tab", { name: "gitzourite-revue" })
      ).not.toBeInTheDocument()
    })
    expect(
      screen.getByRole("tab", { name: "gitzourite", selected: true })
    ).toBeInTheDocument()
  })

  it("asks again for a work tree with changes, with git's words, and forces only then", async () => {
    const mocks = await setUp({ dirty: true })
    await userEvent.click(
      within(await askToRemove()).getByRole("button", { name: "Supprimer" })
    )

    const dirty = await screen.findByRole("alertdialog", {
      name: `${WORKTREE} contient des modifications`,
    })
    expect(dirty).toHaveAccessibleDescription(
      "Ses modifications non commitées et ses fichiers non suivis seront perdus."
    )
    expect(
      within(dirty).getByRole("button", { name: "Détails" })
    ).toBeInTheDocument()
    expect(mocks.world.linkedWorktreeHolding(gitzourite.path, BRANCH)).toBe(
      WORKTREE
    )
    await userEvent.click(
      within(dirty).getByRole("button", { name: "Supprimer quand même" })
    )

    await waitFor(() => {
      expect(
        mocks.world.linkedWorktreeHolding(gitzourite.path, BRANCH)
      ).toBeNull()
    })
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument()
  })

  it("keeps a work tree with changes when asked to", async () => {
    const mocks = await setUp({ dirty: true })
    await userEvent.click(
      within(await askToRemove()).getByRole("button", { name: "Supprimer" })
    )

    await userEvent.click(
      within(
        await screen.findByRole("alertdialog", {
          name: `${WORKTREE} contient des modifications`,
        })
      ).getByRole("button", { name: "Garder le worktree" })
    )

    await waitFor(() => {
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument()
    })
    expect(mocks.world.linkedWorktreeHolding(gitzourite.path, BRANCH)).toBe(
      WORKTREE
    )
  })
})

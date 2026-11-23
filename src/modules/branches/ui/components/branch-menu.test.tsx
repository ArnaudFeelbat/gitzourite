import { fireEvent, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it } from "vitest"

import { MOCK_REPOSITORIES } from "@/modules/repositories/infrastructure/mock/mock-machine"
import type { MockEnvironment } from "@/shared/infrastructure/mock/mock-environment"
import type { MockCommit } from "@/shared/infrastructure/mock/mock-git-types"
import { giveElementsASize } from "@/test/history"
import { instantMocks, renderApp } from "@/test/render-app"
import {
  instantRepositories,
  known,
  withLinkedWorktree,
} from "@/test/repositories"

const { gitzourite } = MOCK_REPOSITORIES
const WORKTREE = "/Users/vous/Projets/gitzourite-revue"

/** gitzourite shown, with `branch` checked out in a linked work tree. */
async function setUp(
  branch: string,
  mocks: MockEnvironment = instantMocks()
): Promise<MockEnvironment> {
  const linked = await withLinkedWorktree(mocks, {
    repository: gitzourite,
    worktree: WORKTREE,
    branch,
  })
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
        ...linked,
      },
    },
    mocks
  )
  return mocks
}

async function tree(): Promise<HTMLElement> {
  return screen.findByRole("tree", { name: "Branches" })
}

/** Opens the sidebar's menu of the branch whose row's name starts so. */
async function sidebarMenuOf(name: string): Promise<HTMLElement> {
  fireEvent.contextMenu(
    await within(await tree()).findByRole("treeitem", {
      name: new RegExp(`^${name}`),
    })
  )
  return screen.findByRole("menu", { name: `Actions sur ${name}` })
}

function itemsOf(menu: HTMLElement): readonly (string | null)[] {
  return within(menu)
    .getAllByRole("menuitem")
    .map((item) => item.getAttribute("aria-label"))
}

const REMOVE = "Supprimer ce worktree…"
const REMOVE_BOTH = "Supprimer le worktree et la branche…"

describe("A branch checked out in another work tree", () => {
  it("offers to remove that work tree, after Renommer…, and no deletion", async () => {
    await setUp("fix/onglets")

    const menu = await sidebarMenuOf("fix/onglets")

    await within(menu).findByRole("menuitem", { name: REMOVE })
    const items = itemsOf(menu)
    const rename = items.indexOf("Renommer…")
    expect(items.slice(rename + 1, rename + 3)).toEqual([REMOVE, REMOVE_BOTH])
    const deletion = within(menu).getByRole("menuitem", { name: "Supprimer…" })
    expect(deletion).toHaveAttribute("aria-disabled", "true")
    expect(deletion).toHaveAccessibleDescription(
      `Checkoutée dans le worktree ${WORKTREE}.`
    )
  })

  it("is the only one offered so: other branches and HEAD's are not", async () => {
    await setUp("fix/onglets")
    await sidebarMenuOf("fix/onglets")
    await screen.findByRole("menuitem", { name: REMOVE })
    await userEvent.keyboard("{Escape}")

    for (const name of ["fix/cherry-pick", "develop"]) {
      const menu = await sidebarMenuOf(name)
      expect(itemsOf(menu)).not.toContain(REMOVE)
      expect(itemsOf(menu)).not.toContain(REMOVE_BOTH)
      await userEvent.keyboard("{Escape}")
    }
    expect(
      within(await sidebarMenuOf("fix/cherry-pick")).getByRole("menuitem", {
        name: "Supprimer…",
      })
    ).not.toHaveAttribute("aria-disabled", "true")
  })

  it("is offered in the graph's commit menu too", async () => {
    const mocks = instantMocks()
    const repository = mocks.world.repository(gitzourite.path)
    const head = repository.commits.find(
      ({ sha }) => sha === repository.headSha
    )
    const below = repository.commits.find(({ sha }) => sha === head?.parents[0])
    if (below === undefined) throw new Error("fixture")
    repository.setLocalBranch({
      name: "feat/revue",
      tip: below.sha,
      upstream: null,
    })
    await setUp("feat/revue", mocks)

    const menu = await commitMenuOf(below)

    expect(
      await within(menu).findByRole("menuitem", { name: REMOVE_BOTH })
    ).not.toHaveAttribute("aria-disabled", "true")
    const items = itemsOf(menu)
    const rename = items.indexOf("Renommer…")
    expect(items.slice(rename + 1, rename + 3)).toEqual([REMOVE, REMOVE_BOTH])
    expect(
      within(menu).getByRole("menuitem", { name: "Supprimer…" })
    ).toHaveAccessibleDescription(`Checkoutée dans le worktree ${WORKTREE}.`)
  })

  it("removes the work tree then deletes a merged branch, asking nothing more", async () => {
    const mocks = await setUp("fix/onglets")
    await sidebarMenuOf("fix/onglets")
    await userEvent.click(
      await screen.findByRole("menuitem", { name: REMOVE_BOTH })
    )

    const confirm = await screen.findByRole("alertdialog", {
      name: `Supprimer le worktree ${WORKTREE} et la branche fix/onglets ?`,
    })
    await userEvent.click(
      within(confirm).getByRole("button", { name: "Supprimer" })
    )

    expect(
      await screen.findByText(`Worktree ${WORKTREE} supprimé.`)
    ).toBeInTheDocument()
    expect(
      await screen.findByText("Branche fix/onglets supprimée.")
    ).toBeInTheDocument()
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument()
    expect(
      mocks.world.repository(gitzourite.path).localBranch("fix/onglets")
    ).toBeUndefined()
  })

  it("removes the work tree, then asks before forcing an unmerged branch", async () => {
    const mocks = await setUp("fix/cherry-pick")
    await sidebarMenuOf("fix/cherry-pick")
    await userEvent.click(
      await screen.findByRole("menuitem", { name: REMOVE_BOTH })
    )
    await userEvent.click(
      within(await screen.findByRole("alertdialog")).getByRole("button", {
        name: "Supprimer",
      })
    )

    const unmerged = await screen.findByRole("alertdialog", {
      name: "fix/cherry-pick n’est pas mergée",
    })
    expect(
      mocks.world.linkedWorktreeHolding(gitzourite.path, "fix/cherry-pick")
    ).toBeNull()
    await userEvent.click(
      within(unmerged).getByRole("button", { name: "Supprimer quand même" })
    )

    expect(
      await screen.findByText("Branche fix/cherry-pick supprimée.")
    ).toBeInTheDocument()
    expect(
      mocks.world.repository(gitzourite.path).localBranch("fix/cherry-pick")
    ).toBeUndefined()
  })
})

/** Opens the menu of `commit` alone with a right click on its row. */
async function commitMenuOf(commit: MockCommit): Promise<HTMLElement> {
  const list = await screen.findByRole("listbox", {
    name: "Historique des commits",
  })
  const row = await waitFor(() => {
    const found = within(list)
      .getAllByRole("option")
      .find((candidate) =>
        candidate.textContent.includes(commit.sha.slice(0, 7))
      )
    if (found === undefined) throw new Error(`no row yet: ${commit.subject}`)
    return found
  })
  fireEvent.contextMenu(row)
  return screen.findByRole("menu", {
    name: `Actions sur le commit ${commit.sha.slice(0, 7)}`,
  })
}

import { fireEvent, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it } from "vitest"

import { MOCK_REPOSITORIES } from "@/modules/repositories/infrastructure/mock/mock-machine"
import type { MockGitRepository } from "@/shared/infrastructure/mock/mock-git-world"
import type { MockCommit } from "@/shared/infrastructure/mock/mock-git-types"
import { renderWithRepository } from "@/test/branches"
import { instantMocks } from "@/test/render-app"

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

/** HEAD's commits, newest first: the graph shows them first. */
function headLine(repository: MockGitRepository): readonly MockCommit[] {
  const reachable = repository.reachableFrom(
    repository.headSha === null ? [] : [repository.headSha]
  )
  return repository.commits.filter(({ sha }) => reachable.has(sha))
}

/** A commit of HEAD's line that HEAD is not on. */
function notHead(repository: MockGitRepository): MockCommit {
  const [, commit] = headLine(repository)
  if (commit === undefined) throw new Error("fixture")
  return commit
}

/** Opens the menu of `commit` alone with a right click on its row. */
async function menuOf(commit: MockCommit): Promise<HTMLElement> {
  fireEvent.contextMenu(await rowOf(commit))
  return screen.findByRole("menu", {
    name: `Actions sur le commit ${commit.sha.slice(0, 7)}`,
  })
}

function setUp() {
  const mocks = instantMocks()
  const repository = mocks.world.repository(gitzourite.path)
  renderWithRepository(gitzourite, mocks)
  return { repository, commit: notHead(repository) }
}

describe("The branches' entries in a commit's menu", () => {
  it("come before the cherry-pick, for one commit", async () => {
    const { commit } = setUp()

    const menu = await menuOf(commit)

    expect(
      within(menu)
        .getAllByRole("menuitem")
        .map((item) => item.getAttribute("aria-label"))
    ).toEqual([
      "Créer une branche ici…",
      "Checkout ce commit",
      "Cherry-pick sur develop…",
    ])
  })

  it("are not offered for several commits", async () => {
    const { repository } = setUp()
    const [newer, older] = headLine(repository)
    if (newer === undefined || older === undefined) throw new Error("fixture")
    await userEvent.click(await rowOf(newer))
    expect(await rowOf(newer)).toHaveAttribute("aria-selected", "true")
    fireEvent.click(await rowOf(older), { metaKey: true })

    fireEvent.contextMenu(await rowOf(older))

    const menu = await screen.findByRole("menu", {
      name: "Actions sur 2 commits",
    })
    expect(
      within(menu).queryByRole("menuitem", { name: "Checkout ce commit" })
    ).not.toBeInTheDocument()
    expect(
      within(menu).queryByRole("menuitem", { name: "Créer une branche ici…" })
    ).not.toBeInTheDocument()
  })

  it("create a branch starting at the commit", async () => {
    const { repository, commit } = setUp()

    await userEvent.click(
      within(await menuOf(commit)).getByRole("menuitem", {
        name: "Créer une branche ici…",
      })
    )
    const dialog = await screen.findByRole("dialog", {
      name: "Créer une branche",
    })
    expect(dialog).toHaveTextContent(
      `La nouvelle branche part de ${commit.sha.slice(0, 7)}.`
    )
    await userEvent.click(
      within(dialog).getByRole("checkbox", {
        name: "Basculer sur la nouvelle branche",
      })
    )
    await userEvent.type(
      within(dialog).getByRole("textbox", { name: "Nom de la branche" }),
      "feat/ici{Enter}"
    )

    expect(await screen.findByText("Branche feat/ici créée.")).toBeVisible()
    expect(repository.localBranch("feat/ici")?.tip).toBe(commit.sha)
  })

  it("check the commit out as a detached HEAD, then say it is HEAD already", async () => {
    const { repository, commit } = setUp()

    await userEvent.click(
      within(await menuOf(commit)).getByRole("menuitem", {
        name: "Checkout ce commit",
      })
    )

    expect(
      await screen.findByText(
        `HEAD est détachée sur ${commit.sha.slice(0, 7)} : aucune branche n’est checkoutée. Créez une branche pour garder les commits que vous ferez ici.`
      )
    ).toBeVisible()
    expect(repository.head).toEqual({ kind: "detached", sha: commit.sha })
    await waitFor(async () => {
      const entry = within(await menuOf(commit)).getByRole("menuitem", {
        name: "Checkout ce commit",
      })
      expect(entry).toHaveAttribute("aria-disabled", "true")
      expect(entry).toHaveAccessibleDescription(
        "HEAD est déjà détachée sur ce commit."
      )
    })
  })

  it("say a checkout that would overwrite local changes was refused", async () => {
    const mocks = instantMocks()
    const repository = mocks.world.repository(gitzourite.path)
    const [, ...older] = headLine(repository)
    const commit = older.find(({ files }) => files.length > 0)
    const touched = commit?.files[0]
    if (commit === undefined || touched === undefined)
      throw new Error("fixture")
    repository.workTree.write({
      status: "modified",
      path: touched.path,
      oldPath: null,
      diff: { kind: "binary" },
    })
    const before = repository.head
    renderWithRepository(gitzourite, mocks)

    await userEvent.click(
      within(await menuOf(commit)).getByRole("menuitem", {
        name: "Checkout ce commit",
      })
    )

    expect(
      await screen.findByText(
        "Checkout impossible : vos modifications locales seraient écrasées. Commitez-les d’abord."
      )
    ).toBeVisible()
    expect(repository.head).toEqual(before)
  })
})

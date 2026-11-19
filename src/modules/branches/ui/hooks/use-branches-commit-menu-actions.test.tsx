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
  it("come before the integration's cherry-pick and revert, for one commit", async () => {
    const { commit } = setUp()

    const menu = await menuOf(commit)

    expect(
      within(menu)
        .getAllByRole("menuitem")
        .map((item) => item.getAttribute("aria-label"))
    ).toEqual([
      "Créer un worktree depuis",
      "Créer une branche ici…",
      "Checkout ce commit",
      "Reset develop sur ce commit",
      "Cherry-pick sur develop…",
      "Revert ce commit",
      "Modifier le message du commit…",
      "Supprimer le commit…",
      "Descendre le commit",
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

  describe("Reset to the commit", () => {
    /** Opens the reset submenu of `commit` with the keyboard. */
    async function resetMenuOf(commit: MockCommit): Promise<HTMLElement> {
      const trigger = within(await menuOf(commit)).getByRole("menuitem", {
        name: "Reset develop sur ce commit",
      })
      trigger.focus()
      await userEvent.keyboard("{ArrowRight}")
      return screen.findByRole("menu", { name: "Reset develop sur ce commit" })
    }

    it("offers the three modes for one commit when HEAD is on a branch", async () => {
      const { commit } = setUp()

      const modes = await resetMenuOf(commit)

      expect(
        within(modes)
          .getAllByRole("menuitem")
          .map((item) => item.getAttribute("aria-label"))
      ).toEqual([
        "Soft : garder les changements indexés",
        "Mixed : garder les changements, non indexés",
        "Hard : abandonner tous les changements…",
      ])
    })

    it("runs a soft reset at once, says so, and reads the repository again", async () => {
      const { repository, commit } = setUp()
      const short = commit.sha.slice(0, 7)

      const modes = await resetMenuOf(commit)
      await waitFor(() => {
        expect(within(modes).getAllByRole("menuitem")[0]).toHaveFocus()
      })
      await userEvent.keyboard("{Enter}")

      expect(
        await screen.findByText(
          `develop est maintenant sur ${short} ; les changements des commits retirés sont indexés.`
        )
      ).toBeVisible()
      expect(repository.localBranch("develop")?.tip).toBe(commit.sha)
      expect(repository.workTree.staged.length).toBeGreaterThan(0)
      // The graph read HEAD again: the commit is HEAD's now.
      await waitFor(async () => {
        const trigger = within(await menuOf(commit)).getByRole("menuitem", {
          name: "Reset develop sur ce commit",
        })
        expect(trigger).toHaveAccessibleDescription(
          "develop est déjà sur ce commit."
        )
      })
    })

    it("runs a mixed reset at once", async () => {
      const { repository, commit } = setUp()

      await userEvent.click(
        within(await resetMenuOf(commit)).getByRole("menuitem", {
          name: "Mixed : garder les changements, non indexés",
        })
      )

      expect(
        await screen.findByText(
          `develop est maintenant sur ${commit.sha.slice(0, 7)} ; les changements des commits retirés sont dans la copie de travail.`
        )
      ).toBeVisible()
      expect(repository.localBranch("develop")?.tip).toBe(commit.sha)
      expect(repository.workTree.staged).toEqual([])
    })

    it("asks before a hard reset, naming the branch, the commit and what is lost", async () => {
      const { repository, commit } = setUp()
      const before = repository.localBranch("develop")?.tip
      const short = commit.sha.slice(0, 7)
      const hard = async () => {
        await userEvent.click(
          within(await resetMenuOf(commit)).getByRole("menuitem", {
            name: "Hard : abandonner tous les changements…",
          })
        )
        return screen.findByRole("alertdialog", {
          name: `Reset hard de develop sur ${short} ?`,
        })
      }

      const dialog = await hard()
      expect(dialog).toHaveTextContent(
        `develop sera ramenée au commit ${short}. Les commits de develop venus après lui seront retirés de la branche, et toutes les modifications non commitées des fichiers suivis seront perdues.`
      )
      await userEvent.click(
        within(dialog).getByRole("button", { name: "Annuler" })
      )
      await waitFor(() => {
        expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument()
      })
      expect(repository.localBranch("develop")?.tip).toBe(before)

      await userEvent.click(
        within(await hard()).getByRole("button", { name: "Reset hard" })
      )

      expect(
        await screen.findByText(`develop est maintenant sur ${short}.`)
      ).toBeVisible()
      expect(repository.localBranch("develop")?.tip).toBe(commit.sha)
      await waitFor(() => {
        expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument()
      })
    })

    it("is disabled on HEAD's own commit, saying why", async () => {
      const mocks = instantMocks()
      const repository = mocks.world.repository(gitzourite.path)
      const [head] = headLine(repository)
      if (head === undefined) throw new Error("fixture")
      renderWithRepository(gitzourite, mocks)

      const trigger = within(await menuOf(head)).getByRole("menuitem", {
        name: "Reset develop sur ce commit",
      })

      expect(trigger).toHaveAttribute("aria-disabled", "true")
      expect(trigger).toHaveAccessibleDescription(
        "develop est déjà sur ce commit."
      )
    })

    it("is not offered while HEAD is detached", async () => {
      const mocks = instantMocks()
      const repository = mocks.world.repository(gitzourite.path)
      const commit = notHead(repository)
      repository.setHead({ kind: "detached", sha: repository.headSha ?? "" })
      renderWithRepository(gitzourite, mocks)

      const menu = await menuOf(commit)

      expect(
        within(menu).queryByRole("menuitem", { name: /^Reset/ })
      ).not.toBeInTheDocument()
    })

    it("says a reset was refused while an operation is in progress", async () => {
      const mocks = instantMocks()
      const repository = mocks.world.repository(gitzourite.path)
      const commit = notHead(repository)
      const before = repository.localBranch("develop")?.tip
      repository.setOperation({
        kind: "merge",
        theirs: commit.sha,
        message: { subject: "Merge", body: "" },
        files: [],
      })
      renderWithRepository(gitzourite, mocks)

      await userEvent.click(
        within(await resetMenuOf(commit)).getByRole("menuitem", {
          name: "Soft : garder les changements indexés",
        })
      )

      expect(
        await screen.findByText(
          "Reset impossible : une opération est en cours. Terminez-la ou annulez-la d’abord."
        )
      ).toBeVisible()
      expect(repository.localBranch("develop")?.tip).toBe(before)
    })
  })
})

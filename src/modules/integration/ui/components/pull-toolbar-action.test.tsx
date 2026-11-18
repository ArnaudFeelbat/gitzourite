import { screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it } from "vitest"

import { MOCK_REPOSITORIES } from "@/modules/repositories/infrastructure/mock/mock-machine"
import type { MockEnvironment } from "@/shared/infrastructure/mock/mock-environment"
import { renderWithRepository } from "@/test/branches"
import { openBranches } from "@/test/integration"
import { instantMocks } from "@/test/render-app"

const { gitzourite, lanterne } = MOCK_REPOSITORIES

async function toolbar(): Promise<HTMLElement> {
  return screen.findByRole("toolbar", { name: "Actions du dépôt" })
}

async function tree(): Promise<HTMLElement> {
  return screen.findByRole("tree", { name: "Branches" })
}

async function graph(): Promise<HTMLElement> {
  return screen.findByRole("listbox", { name: "Historique des commits" })
}

/** The toolbar's Pull, once the branch checked out is known. */
async function pullButton(): Promise<HTMLElement> {
  return within(await toolbar()).findByRole("button", { name: "Pull" })
}

/** Mocks with gitzourite's open branch `which` checked out. */
function checkedOut(which: "behind" | "ahead"): {
  readonly mocks: MockEnvironment
  readonly branch: string
} {
  const mocks = instantMocks()
  const repository = mocks.world.repository(gitzourite.path)
  const branch = openBranches(repository)[which]
  repository.setHead({ kind: "branch", name: branch })
  return { mocks, branch }
}

/**
 * Opens the Pull's menu from the keyboard. A click would not do in jsdom:
 * with every element at (0, 0), the resizable panels' separators take the
 * pointerdown, and the menu opens on the mousedown that follows it.
 */
async function openModes(): Promise<void> {
  const trigger = within(await toolbar()).getByRole("button", {
    name: "Mode de pull",
  })
  // Disabled while a pull runs, which ends once every view read it again.
  await waitFor(() => {
    expect(trigger).not.toHaveAttribute("aria-disabled", "true")
  })
  trigger.focus()
  await userEvent.keyboard("{Enter}")
  await screen.findByRole("menu")
}

/** Picks a mode in the Pull's menu, which pulls in it. */
async function pullWith(mode: string): Promise<void> {
  await openModes()
  await userEvent.click(
    await screen.findByRole("menuitemradio", { name: mode })
  )
}

/** Waits for the toolbar's Pull to be ready, then clicks it. */
async function pull(): Promise<void> {
  const button = await pullButton()
  await within(await tree()).findAllByRole("treeitem")
  await userEvent.click(button)
}

describe("PullToolbarAction", () => {
  it("fast-forwards the branch behind its remote, which then has nothing left to pull", async () => {
    const { mocks, branch } = checkedOut("behind")
    renderWithRepository(gitzourite, mocks)
    expect(
      await within(await tree()).findByRole("treeitem", {
        name: `${branch}, branche courante, 2 commits à tirer`,
      })
    ).toBeInTheDocument()

    await pull()

    expect(
      await screen.findByText(`${branch} mise à jour depuis origin/${branch}.`)
    ).toBeInTheDocument()
    expect(
      await within(await tree()).findByRole("treeitem", {
        name: `${branch}, branche courante`,
      })
    ).toBeInTheDocument()
  })

  it("merges what others pushed into a branch with commits of its own", async () => {
    const { mocks, branch } = checkedOut("ahead")
    renderWithRepository(gitzourite, mocks)

    await pull()

    expect(
      await screen.findByText(`${branch} mise à jour depuis origin/${branch}.`)
    ).toBeInTheDocument()
    expect(
      await within(await graph()).findByRole("option", {
        name: new RegExp(`Merge branch '${branch}' of`),
      })
    ).toBeInTheDocument()
  })

  it("rebases when picked in its menu, and keeps that mode for the next Pull", async () => {
    const { mocks, branch } = checkedOut("ahead")
    const repository = mocks.world.repository(gitzourite.path)
    renderWithRepository(gitzourite, mocks)
    await within(await tree()).findAllByRole("treeitem")

    await pullWith("Pull (rebase)")

    expect(
      await screen.findByText(`${branch} mise à jour depuis origin/${branch}.`)
    ).toBeInTheDocument()
    const head = repository.commit(repository.headSha ?? "")
    expect(head?.parents).toHaveLength(1)
    await openModes()
    expect(
      await screen.findByRole("menuitemradio", { name: "Pull (rebase)" })
    ).toBeChecked()
  })

  it("refuses a fast-forward only when the branches diverged, and says to merge or rebase", async () => {
    const { mocks, branch } = checkedOut("ahead")
    renderWithRepository(gitzourite, mocks)
    await within(await tree()).findAllByRole("treeitem")

    await pullWith("Pull (fast-forward uniquement)")

    expect(
      await screen.findByText(
        `${branch} et origin/${branch} ont divergé : faites un pull avec merge ou rebase.`
      )
    ).toBeInTheDocument()
  })

  it("says when the branch is already up to date", async () => {
    renderWithRepository(gitzourite)

    await pull()

    expect(
      await screen.findByText("develop est déjà à jour avec origin/develop.")
    ).toBeInTheDocument()
  })

  it("says when the remote cannot be reached, with git's words", async () => {
    const mocks = instantMocks()
    const repository = mocks.world.repository(lanterne.path)
    repository.setOperation(null)
    repository.workTree.clearConflicts()
    repository.setHead({ kind: "branch", name: "develop" })
    renderWithRepository(lanterne, mocks)

    await pull()

    const message = await screen.findByText(
      "Le dépôt distant est injoignable. Vérifiez votre connexion."
    )
    // Toasts of earlier tests may still be listed: this one's details.
    const toast = message.closest("li")
    if (!(toast instanceof HTMLElement)) throw new Error("no toast")
    await userEvent.click(
      within(toast).getByRole("button", { name: "Détails" })
    )
    expect(
      await screen.findByText(/Could not resolve host/)
    ).toBeInTheDocument()
  })

  it("stays disabled while a cherry-pick is in progress, saying why", async () => {
    renderWithRepository(lanterne)

    const button = await pullButton()
    await userEvent.hover(button)

    expect(
      await screen.findByText(
        "Un cherry-pick est en cours : continuez-le ou annulez-le d’abord."
      )
    ).toBeInTheDocument()
    expect(button).toHaveAttribute("aria-disabled", "true")
    expect(
      within(await toolbar()).getByRole("button", { name: "Mode de pull" })
    ).toHaveAttribute("aria-disabled", "true")
  })

  it("stays disabled on a branch that tracks nothing, saying why", async () => {
    const mocks = instantMocks()
    const repository = mocks.world.repository(gitzourite.path)
    const develop = repository.localBranch("develop")
    if (develop === undefined) throw new Error("fixture")
    repository.setLocalBranch({ ...develop, name: "feat/solo", upstream: null })
    repository.setHead({ kind: "branch", name: "feat/solo" })
    renderWithRepository(gitzourite, mocks)

    await userEvent.hover(await pullButton())

    expect(
      await screen.findByText(
        "feat/solo ne suit aucune branche distante : rien à puller."
      )
    ).toBeInTheDocument()
    expect(await pullButton()).toHaveAttribute("aria-disabled", "true")
  })

  it("stays disabled on a detached HEAD, saying why", async () => {
    const mocks = instantMocks()
    const repository = mocks.world.repository(lanterne.path)
    repository.setOperation(null)
    repository.workTree.clearConflicts()
    renderWithRepository(lanterne, mocks)

    await userEvent.hover(await pullButton())

    expect(
      await screen.findByText(/^HEAD est détachée : aucune branche/)
    ).toBeInTheDocument()
  })

  it("pulls in each mode from the palette", async () => {
    const { mocks, branch } = checkedOut("behind")
    renderWithRepository(gitzourite, mocks)
    await within(await tree()).findAllByRole("treeitem")
    await userEvent.keyboard("{Control>}k{/Control}")

    await screen.findByRole("option", { name: "Pull (merge)" })
    expect(
      screen.getByRole("option", { name: "Pull (rebase)" })
    ).toBeInTheDocument()
    await userEvent.click(
      screen.getByRole("option", { name: "Pull (fast-forward uniquement)" })
    )

    expect(
      await screen.findByText(`${branch} mise à jour depuis origin/${branch}.`)
    ).toBeInTheDocument()
  })
})

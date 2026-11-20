import { fireEvent, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it } from "vitest"

import { MOCK_REPOSITORIES } from "@/modules/repositories/infrastructure/mock/mock-machine"
import { renderWithRepository } from "@/test/branches"
import { instantMocks } from "@/test/render-app"

const { gitzourite, lanterne } = MOCK_REPOSITORIES

async function tree(): Promise<HTMLElement> {
  return screen.findByRole("tree", { name: "Branches" })
}

/** Opens the branch's menu, and asks to delete it. */
async function askToDelete(name: RegExp): Promise<void> {
  renderWithRepository(gitzourite)
  fireEvent.contextMenu(
    await within(await tree()).findByRole("treeitem", { name })
  )
  await userEvent.click(
    await screen.findByRole("menuitem", { name: "Supprimer…" })
  )
}

describe("DeleteBranchDialogs", () => {
  it("deletes a merged branch once confirmed", async () => {
    await askToDelete(/^fix\/onglets/)
    const confirm = await screen.findByRole("alertdialog", {
      name: "Supprimer la branche fix/onglets ?",
    })

    await userEvent.click(
      within(confirm).getByRole("button", { name: "Supprimer" })
    )

    expect(
      await screen.findByText("Branche fix/onglets supprimée.")
    ).toBeInTheDocument()
    await waitFor(async () => {
      expect(
        within(await tree()).queryByRole("treeitem", { name: /^fix\/onglets/ })
      ).not.toBeInTheDocument()
    })
  })

  it("asks again for an unmerged branch, and forces only then", async () => {
    await askToDelete(/^fix\/cherry-pick/)
    await userEvent.click(
      within(await screen.findByRole("alertdialog")).getByRole("button", {
        name: "Supprimer",
      })
    )

    const unmerged = await screen.findByRole("alertdialog", {
      name: "fix/cherry-pick n’est pas mergée",
    })
    await userEvent.click(
      within(unmerged).getByRole("button", { name: "Supprimer quand même" })
    )

    expect(
      await screen.findByText("Branche fix/cherry-pick supprimée.")
    ).toBeInTheDocument()
  })

  it("keeps an unmerged branch when asked to", async () => {
    await askToDelete(/^fix\/cherry-pick/)
    await userEvent.click(
      within(await screen.findByRole("alertdialog")).getByRole("button", {
        name: "Supprimer",
      })
    )

    await userEvent.click(
      within(
        await screen.findByRole("alertdialog", {
          name: "fix/cherry-pick n’est pas mergée",
        })
      ).getByRole("button", { name: "Garder la branche" })
    )

    await waitFor(() => {
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument()
    })
    expect(
      within(await tree()).getByRole("treeitem", { name: /^fix\/cherry-pick/ })
    ).toBeInTheDocument()
  })

  it("offers no deletion of the branch checked out", async () => {
    renderWithRepository(gitzourite)

    fireEvent.contextMenu(
      await within(await tree()).findByRole("treeitem", { name: /^develop,/ })
    )

    expect(
      await screen.findByRole("menuitem", { name: "Supprimer…" })
    ).toHaveAttribute("aria-disabled", "true")
  })

  it("names the work tree holding a branch it cannot delete", async () => {
    const mocks = instantMocks()
    const worktree = `${gitzourite.path}-revue`
    mocks.world.addWorktree(gitzourite.path, worktree, {
      kind: "branch",
      name: "fix/onglets",
    })
    renderWithRepository(gitzourite, mocks)
    fireEvent.contextMenu(
      await within(await tree()).findByRole("treeitem", {
        name: /^fix\/onglets/,
      })
    )
    await userEvent.click(
      await screen.findByRole("menuitem", { name: "Supprimer…" })
    )

    await userEvent.click(
      within(await screen.findByRole("alertdialog")).getByRole("button", {
        name: "Supprimer",
      })
    )

    expect(
      await screen.findByText(
        `Impossible de supprimer fix/onglets : elle est checkoutée dans le worktree ${worktree}.`
      )
    ).toBeInTheDocument()
    expect(
      mocks.world.repository(gitzourite.path).localBranch("fix/onglets")
    ).toBeDefined()
  })

  it("deletes a branch and its remote one, asking again when unmerged", async () => {
    const mocks = instantMocks()
    renderWithRepository(gitzourite, mocks)
    fireEvent.contextMenu(
      await within(await tree()).findByRole("treeitem", {
        name: /^fix\/cherry-pick/,
      })
    )
    await userEvent.click(
      await screen.findByRole("menuitem", {
        name: "Supprimer fix/cherry-pick et origin/fix/cherry-pick…",
      })
    )
    const confirm = await screen.findByRole("alertdialog", {
      name: "Supprimer fix/cherry-pick et origin/fix/cherry-pick ?",
    })
    await userEvent.click(
      within(confirm).getByRole("button", { name: "Supprimer" })
    )

    await userEvent.click(
      within(
        await screen.findByRole("alertdialog", {
          name: "fix/cherry-pick n’est pas mergée",
        })
      ).getByRole("button", { name: "Supprimer quand même" })
    )

    expect(
      await screen.findByText(
        "Branches fix/cherry-pick et origin/fix/cherry-pick supprimées."
      )
    ).toBeInTheDocument()
    const repository = mocks.world.repository(gitzourite.path)
    expect(repository.localBranch("fix/cherry-pick")).toBeUndefined()
    expect(
      repository.remoteServerBranch("origin", "fix/cherry-pick")
    ).toBeUndefined()
  })

  it("says the local branch went when its remote one could not", async () => {
    const mocks = instantMocks()
    const repository = mocks.world.repository(lanterne.path)
    const tip = repository.remoteBranch("origin", "feat/export-pdf")?.tip ?? ""
    repository.setLocalBranch({
      name: "feat/export",
      tip,
      upstream: { remote: "origin", name: "feat/export-pdf" },
    })
    renderWithRepository(lanterne, mocks)
    fireEvent.contextMenu(
      await within(await tree()).findByRole("treeitem", {
        name: /^feat\/export$/,
      })
    )
    await userEvent.click(
      await screen.findByRole("menuitem", {
        name: "Supprimer feat/export et origin/feat/export-pdf…",
      })
    )

    await userEvent.click(
      within(await screen.findByRole("alertdialog")).getByRole("button", {
        name: "Supprimer",
      })
    )

    expect(
      await screen.findByText(
        "feat/export supprimée, pas origin/feat/export-pdf : Dépôt distant injoignable."
      )
    ).toBeInTheDocument()
    expect(repository.localBranch("feat/export")).toBeUndefined()
    expect(repository.remoteBranch("origin", "feat/export-pdf")).toBeDefined()
  })

  it("offers deleting both only with a remote branch, never a shared one", async () => {
    renderWithRepository(gitzourite)
    fireEvent.contextMenu(
      await within(await tree()).findByRole("treeitem", { name: /^main$/ })
    )

    expect(
      await screen.findByRole("menuitem", {
        name: "Supprimer main et origin/main…",
      })
    ).toHaveAttribute("aria-disabled", "true")
    await userEvent.keyboard("{Escape}")

    fireEvent.contextMenu(
      await within(await tree()).findByRole("treeitem", {
        name: /^fix\/onglets/,
      })
    )
    await screen.findByRole("menuitem", { name: "Supprimer…" })
    expect(
      screen.queryByRole("menuitem", { name: /^Supprimer fix\/onglets et/ })
    ).not.toBeInTheDocument()
  })
})

import { fireEvent, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it } from "vitest"

import { MOCK_REPOSITORIES } from "@/modules/repositories/infrastructure/mock/mock-machine"
import { renderWithRepository } from "@/test/branches"
import { instantMocks } from "@/test/render-app"

const { gitzourite, lanterne } = MOCK_REPOSITORIES

async function toolbar(): Promise<HTMLElement> {
  return screen.findByRole("toolbar", { name: "Actions du dépôt" })
}

async function tree(): Promise<HTMLElement> {
  return screen.findByRole("tree", { name: "Branches" })
}

/** Pushes `name` from its menu in the sidebar. */
async function pushFromMenu(name: RegExp): Promise<void> {
  fireEvent.contextMenu(
    await within(await tree()).findByRole("treeitem", { name })
  )
  await userEvent.click(await screen.findByRole("menuitem", { name: "Push" }))
}

describe("BranchToolbarActions", () => {
  it("pushes the current branch to its upstream", async () => {
    renderWithRepository(gitzourite)
    await within(await toolbar()).findByRole("button", { name: "develop" })

    await userEvent.click(
      within(await toolbar()).getByRole("button", { name: "Push" })
    )

    expect(
      await screen.findByText("develop poussée vers origin/develop.")
    ).toBeInTheDocument()
    expect(
      await within(await tree()).findByRole("treeitem", {
        name: "develop, branche courante",
      })
    ).toBeInTheDocument()
  })

  it("fetches what others pushed", async () => {
    renderWithRepository(gitzourite)
    await tree()

    await userEvent.click(
      within(await toolbar()).getByRole("button", { name: "Fetch" })
    )

    expect(
      await screen.findByText(
        "Fetch terminé : les branches distantes sont à jour."
      )
    ).toBeInTheDocument()
    expect(
      await within(await tree()).findByRole("treeitem", {
        name: "fix/cherry-pick, 1 commit à pousser, 1 commit à tirer",
      })
    ).toBeInTheDocument()
  })

  it("offers a force push with lease after a rejection, and forces once confirmed", async () => {
    renderWithRepository(gitzourite)
    await userEvent.click(
      within(await toolbar()).getByRole("button", { name: "Fetch" })
    )
    await screen.findByText(
      "Fetch terminé : les branches distantes sont à jour."
    )

    await pushFromMenu(/^fix\/cherry-pick/)
    const offer = await screen.findByRole("alertdialog", {
      name: "Forcer le push de fix/cherry-pick ?",
    })
    expect(offer).toHaveTextContent("--force-with-lease")
    expect(offer).toHaveTextContent("origin/fix/cherry-pick")
    await userEvent.click(
      within(offer).getByRole("button", { name: "Forcer le push" })
    )

    expect(
      await screen.findByText(
        "fix/cherry-pick poussée en force vers origin/fix/cherry-pick."
      )
    ).toBeInTheDocument()
  })

  it("refuses a force push on what was not fetched yet", async () => {
    renderWithRepository(gitzourite)

    await pushFromMenu(/^fix\/cherry-pick/)
    await userEvent.click(
      within(await screen.findByRole("alertdialog")).getByRole("button", {
        name: "Forcer le push",
      })
    )

    expect(
      await screen.findByText(
        /la branche distante a bougé depuis le dernier fetch/
      )
    ).toBeInTheDocument()
  })

  it("never offers to force main, and advises a pull", async () => {
    const mocks = instantMocks()
    const repository = mocks.world.repository(gitzourite.path)
    const develop = repository.localBranch("develop")
    if (develop === undefined) throw new Error("fixture")
    // Someone pushed to origin/main what local main lacks.
    repository.setRemoteServerBranch({
      remote: "origin",
      name: "main",
      tip: develop.tip,
    })
    renderWithRepository(gitzourite, mocks)

    await pushFromMenu(/^main$/)

    expect(
      await screen.findByText(/Faites un pull, puis poussez à nouveau/)
    ).toBeInTheDocument()
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument()
  })

  it("keeps Push disabled on a detached HEAD, saying why", async () => {
    renderWithRepository(lanterne)
    await within(await toolbar()).findByRole("button", {
      name: /^HEAD détachée/,
    })

    const push = within(await toolbar()).getByRole("button", { name: "Push" })
    expect(push).toHaveAttribute("aria-disabled", "true")
    await userEvent.hover(push)
    expect(
      await screen.findByText(/HEAD est détachée : aucune branche à pousser/)
    ).toBeInTheDocument()
  })

  it("says lanterne's remote cannot be reached on Fetch", async () => {
    renderWithRepository(lanterne)
    await within(await toolbar()).findByRole("button", {
      name: /^HEAD détachée/,
    })

    await userEvent.click(
      within(await toolbar()).getByRole("button", { name: "Fetch" })
    )

    expect(
      await screen.findByText(
        "Le dépôt distant est injoignable. Vérifiez votre connexion."
      )
    ).toBeInTheDocument()
    await waitFor(() => {
      expect(
        within(
          screen.getByRole("toolbar", { name: "Actions du dépôt" })
        ).getByRole("button", { name: "Fetch" })
      ).not.toHaveAttribute("aria-disabled", "true")
    })
  })
})

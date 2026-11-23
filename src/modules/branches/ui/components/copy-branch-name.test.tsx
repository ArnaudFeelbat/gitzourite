import { fireEvent, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"

import { MOCK_REPOSITORIES } from "@/modules/repositories/infrastructure/mock/mock-machine"
import { giveElementsASize } from "@/test/history"
import { instantMocks, renderApp } from "@/test/render-app"
import { instantRepositories, known } from "@/test/repositories"

const { gitzourite } = MOCK_REPOSITORIES

/** gitzourite shown; the user-event instance stubs the clipboard. */
function renderGitzourite() {
  const user = userEvent.setup()
  const mocks = instantMocks()
  giveElementsASize()
  renderApp(
    "/",
    {
      repositories: instantRepositories({
        kept: {
          tabs: [known(gitzourite)],
          activePath: gitzourite.path,
          recents: [],
        },
      }),
    },
    mocks
  )
  return { user, mocks }
}

/** Opens the sidebar's menu of the first row whose name starts so. */
async function sidebarMenuOf(name: string): Promise<HTMLElement> {
  const tree = await screen.findByRole("tree", { name: "Branches" })
  const [row] = await within(tree).findAllByRole("treeitem", {
    name: new RegExp(`^${name}(,|$)`),
  })
  if (row === undefined) throw new Error(`no row ${name}`)
  fireEvent.contextMenu(row)
  return screen.findByRole("menu", { name: `Actions sur ${name}` })
}

describe("Copying a branch's name", () => {
  it("puts a local branch's name on the clipboard from its menu", async () => {
    const { user } = renderGitzourite()

    const menu = await sidebarMenuOf("develop")
    await user.click(
      within(menu).getByRole("menuitem", { name: "Copier le nom" })
    )

    expect(
      await screen.findByText("develop copié dans le presse-papiers.")
    ).toBeInTheDocument()
    expect(await navigator.clipboard.readText()).toBe("develop")
  })

  it("copies a remote branch with its remote: origin/develop", async () => {
    const { user } = renderGitzourite()

    const menu = await sidebarMenuOf("origin/develop")
    await user.click(
      within(menu).getByRole("menuitem", { name: "Copier le nom" })
    )

    await screen.findByText("origin/develop copié dans le presse-papiers.")
    expect(await navigator.clipboard.readText()).toBe("origin/develop")
  })

  it("is offered for a branch label in the graph's commit menu", async () => {
    const { user, mocks } = renderGitzourite()
    const repository = mocks.world.repository(gitzourite.path)
    const head = repository.commits.find(
      ({ sha }) => sha === repository.headSha
    )
    if (head === undefined) throw new Error("fixture")
    const list = await screen.findByRole("listbox", {
      name: "Historique des commits",
    })
    const row = await waitFor(() => {
      const found = within(list)
        .getAllByRole("option")
        .find((option) => option.textContent.includes(head.sha.slice(0, 7)))
      if (found === undefined) throw new Error("no row yet")
      return found
    })
    fireEvent.contextMenu(row)
    const menu = await screen.findByRole("menu", {
      name: `Actions sur le commit ${head.sha.slice(0, 7)}`,
    })

    const [copy] = within(menu).getAllByRole("menuitem", {
      name: "Copier le nom",
    })
    if (copy === undefined) throw new Error("no entry")
    await user.click(copy)

    expect(await navigator.clipboard.readText()).toBe("develop")
  })

  it("says so when the clipboard refuses", async () => {
    const { user } = renderGitzourite()
    vi.spyOn(navigator.clipboard, "writeText").mockRejectedValue(
      new Error("denied")
    )

    const menu = await sidebarMenuOf("develop")
    await user.click(
      within(menu).getByRole("menuitem", { name: "Copier le nom" })
    )

    expect(
      await screen.findByText(
        "Impossible de copier develop dans le presse-papiers."
      )
    ).toBeInTheDocument()
  })
})

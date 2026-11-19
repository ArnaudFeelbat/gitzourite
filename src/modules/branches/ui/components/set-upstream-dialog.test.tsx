import { fireEvent, screen, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it } from "vitest"

import { MOCK_REPOSITORIES } from "@/modules/repositories/infrastructure/mock/mock-machine"
import { renderWithRepository } from "@/test/branches"
import { instantMocks } from "@/test/render-app"

const { gitzourite } = MOCK_REPOSITORIES

async function tree(): Promise<HTMLElement> {
  return screen.findByRole("tree", { name: "Branches" })
}

/** Opens the branch's menu, and asks to set its upstream. */
async function askForUpstream(name: RegExp): Promise<HTMLElement> {
  fireEvent.contextMenu(
    await within(await tree()).findByRole("treeitem", { name })
  )
  await userEvent.click(
    await screen.findByRole("menuitem", { name: "Définir l’upstream…" })
  )
  return screen.findByRole("dialog", { name: /^Upstream de / })
}

describe("SetUpstreamDialog", () => {
  it("starts from the upstream tracked, and tracks another remote branch", async () => {
    const mocks = instantMocks()
    renderWithRepository(gitzourite, mocks)
    const dialog = await askForUpstream(/^main$/)
    expect(within(dialog).getByText("main suit origin/main.")).toBeVisible()
    const picker = await within(dialog).findByRole("combobox", {
      name: "Branche distante",
    })
    expect(picker).toHaveTextContent("origin/main")
    expect(
      within(dialog).getByRole("button", { name: "Définir l’upstream" })
    ).toBeDisabled()

    await userEvent.click(picker)
    await userEvent.click(
      await screen.findByRole("option", { name: "origin/feat/export-pdf" })
    )
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Définir l’upstream" })
    )

    expect(
      await screen.findByText("main suit désormais origin/feat/export-pdf.")
    ).toBeInTheDocument()
    expect(
      mocks.world.repository(gitzourite.path).localBranch("main")?.upstream
    ).toEqual({ remote: "origin", name: "feat/export-pdf" })
  })

  it("stops a branch tracking anything", async () => {
    const mocks = instantMocks()
    renderWithRepository(gitzourite, mocks)
    const dialog = await askForUpstream(/^main$/)

    await userEvent.click(
      await within(dialog).findByRole("button", { name: "Ne plus suivre" })
    )

    expect(
      await screen.findByText("main ne suit plus aucune branche distante.")
    ).toBeInTheDocument()
    expect(
      mocks.world.repository(gitzourite.path).localBranch("main")?.upstream
    ).toBeNull()
  })

  it("picks origin's branch of the same name for a branch tracking nothing", async () => {
    const mocks = instantMocks()
    const repository = mocks.world.repository(gitzourite.path)
    const tip = repository.remoteBranch("origin", "feat/export-pdf")?.tip ?? ""
    repository.setLocalBranch({ name: "feat/export-pdf", tip, upstream: null })
    renderWithRepository(gitzourite, mocks)

    const dialog = await askForUpstream(/^feat\/export-pdf$/)

    expect(
      within(dialog).getByText(
        "feat/export-pdf ne suit aucune branche distante."
      )
    ).toBeVisible()
    expect(
      within(dialog).getByRole("combobox", { name: "Branche distante" })
    ).toHaveTextContent("origin/feat/export-pdf")
    expect(
      within(dialog).queryByRole("button", { name: "Ne plus suivre" })
    ).not.toBeInTheDocument()
  })
})

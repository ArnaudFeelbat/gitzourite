import { fireEvent, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it } from "vitest"

import { MOCK_REPOSITORIES } from "@/modules/repositories/infrastructure/mock/mock-machine"
import type { KnownRepository } from "@/modules/repositories/domain/repository"
import type { MockEnvironment } from "@/shared/infrastructure/mock/mock-environment"
import { giveElementsASize } from "@/test/history"
import { instantMocks, renderApp } from "@/test/render-app"
import { instantRepositories, known } from "@/test/repositories"

const { canopee, gitzourite, lanterne, brouillon } = MOCK_REPOSITORIES

/** The app with `repository` open and its work in progress selected. */
async function renderStaging(
  repository: KnownRepository,
  mocks: MockEnvironment = instantMocks()
): Promise<HTMLElement> {
  giveElementsASize()
  renderApp(
    `/?repo=${encodeURIComponent(repository.path)}&pinned=wip`,
    {
      repositories: instantRepositories({
        kept: {
          tabs: [known(repository)],
          activePath: repository.path,
          recents: [],
        },
      }),
    },
    mocks
  )
  return screen.findByRole("form", { name: "Commit" })
}

/**
 * Types into a field. Focused first rather than clicked: in jsdom every
 * box is at 0,0, where the resizable panels' handle takes the pointer.
 */
/**
 * Pasted in one input: typed key by key, every key renders the whole shell
 * with its graph again, which a busy machine turns into a timeout. What the
 * form does with its text is the same either way.
 */
async function typeInto(field: HTMLElement, text: string): Promise<void> {
  field.focus()
  await userEvent.paste(text)
}

function summary(form: HTMLElement): HTMLElement {
  return within(form).getByRole("textbox", { name: "Résumé" })
}

function submit(form: HTMLElement): HTMLElement {
  return within(form).getByRole("button", { name: /^(Commit|Amend)/ })
}

async function graph(): Promise<HTMLElement> {
  return screen.findByRole("listbox", { name: "Historique des commits" })
}

describe("CommitForm", () => {
  it("says what it commits, and why it cannot before a summary is written", async () => {
    const form = await renderStaging(canopee)

    expect(submit(form)).toHaveAccessibleName("Commit 3 fichiers")
    expect(submit(form)).toHaveAttribute("aria-disabled", "true")
    expect(submit(form)).toHaveAccessibleDescription(
      "Écrivez un résumé pour commit."
    )
  })

  it("commits the staged files, empties the form and shows the commit", async () => {
    const form = await renderStaging(canopee)

    await typeInto(summary(form), "Ajoute la barre d’onglets")
    await typeInto(
      within(form).getByRole("textbox", { name: "Description" }),
      "Les onglets se réordonnent."
    )
    await userEvent.click(submit(form))

    expect(await screen.findByText(/^Commit [0-9a-f]{7} créé\.$/)).toBeVisible()
    await waitFor(() => {
      expect(summary(form)).toHaveValue("")
    })
    // Unstaged files are left: the work in progress stays, above the commit.
    const rows = within(await graph()).getAllByRole("option")
    await waitFor(() => {
      expect(rows[1]).toHaveTextContent("Ajoute la barre d’onglets")
    })
    expect(rows[0]).toHaveAccessibleName("// WIP 6 fichiers modifiés")
  })

  it("commits with Cmd+Enter from the summary", async () => {
    const form = await renderStaging(canopee)

    await typeInto(summary(form), "Ajoute la barre d’onglets")
    await userEvent.keyboard("{Meta>}{Enter}{/Meta}")

    expect(await screen.findByText(/^Commit [0-9a-f]{7} créé\.$/)).toBeVisible()
  })

  it("asks for staged files, and amends the last commit's message instead", async () => {
    const form = await renderStaging(gitzourite)

    expect(submit(form)).toHaveAccessibleDescription(
      /^Rien n’est stagé : stagez des fichiers/
    )
    await userEvent.click(
      within(form).getByRole("checkbox", { name: "Amend le dernier commit" })
    )
    expect(summary(form)).not.toHaveValue("")
    fireEvent.change(summary(form), { target: { value: "" } })
    await typeInto(summary(form), "Message corrigé")
    await userEvent.click(submit(form))

    expect(
      await screen.findByText(/^Dernier commit remplacé par [0-9a-f]{7}\.$/)
    ).toBeVisible()
  })

  it("warns that amending rewrites a pushed commit", async () => {
    const form = await renderStaging(lanterne)

    await userEvent.click(
      await within(form).findByRole("checkbox", {
        name: "Amend le dernier commit",
      })
    )

    expect(
      within(form).getByText(/déjà sur une branche distante/)
    ).toBeVisible()
    // Lanterne's conflicts come first.
    expect(submit(form)).toHaveAccessibleDescription(
      "Résolvez d’abord les fichiers en conflit."
    )
  })

  it("reports a hook's refusal with its output, keeping the message", async () => {
    const form = await renderStaging(canopee)

    await typeInto(summary(form), "WIP onglets")
    await userEvent.click(submit(form))

    expect(await screen.findByText("Un hook a refusé le commit.")).toBeVisible()
    expect(summary(form)).toHaveValue("WIP onglets")
  })

  it("selects the first commit of a repository once nothing is left", async () => {
    const mocks = instantMocks()
    mocks.world.repository(brouillon.path).workTree.write({
      status: "untracked",
      path: "README.md",
      oldPath: null,
      diff: { kind: "text", hunks: [], truncated: false },
    })
    const form = await renderStaging(brouillon, mocks)

    await userEvent.click(
      await screen.findByRole("button", { name: "Tout stager" })
    )
    await waitFor(() => {
      expect(submit(form)).toHaveAccessibleName("Commit 1 fichier")
    })
    await typeInto(summary(form), "Premier commit")
    await userEvent.click(submit(form))

    const commit = await within(await graph()).findByRole("option", {
      name: /Premier commit/,
      selected: true,
    })
    expect(commit).toBeInTheDocument()
  })
})

describe("the working copy's palette entries", () => {
  it("focuses the summary from Commit…, and stages everything", async () => {
    const form = await renderStaging(canopee)
    await userEvent.keyboard("{Meta>}k{/Meta}")
    const palette = await screen.findByRole("dialog", {
      name: "Palette de commandes",
    })

    await userEvent.click(
      within(palette).getByRole("option", { name: "Commit…" })
    )

    await waitFor(() => {
      expect(summary(form)).toHaveFocus()
    })

    await userEvent.keyboard("{Meta>}k{/Meta}")
    await userEvent.click(
      within(
        await screen.findByRole("dialog", { name: "Palette de commandes" })
      ).getByRole("option", { name: "Tout stager" })
    )

    expect(
      await screen.findByText("Aucune modification à stager.")
    ).toBeInTheDocument()
  })
})

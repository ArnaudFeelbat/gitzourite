import { screen, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"

import { MOCK_REPOSITORIES } from "@/modules/repositories/infrastructure/mock/mock-machine"
import type { KnownRepository } from "@/modules/repositories/domain/repository"
import { GatewayError } from "@/shared/application"
import { instantClock } from "@/shared/infrastructure/mock/mock-clock"
import {
  pullRequestAddress,
  renderWithPullRequests,
} from "@/test/pull-requests"

import type { PullRequestOverrides } from "../../composition"
import type { MergedPullRequest } from "../../domain/merge"
import { MockGitHub } from "../../infrastructure/mock/mock-github"
import { MockPullRequestHost } from "../../infrastructure/mock/mock-pull-request-host"
import { MockPullRequestMerger } from "../../infrastructure/mock/mock-pull-request-merger"

const { gitzourite, canopee } = MOCK_REPOSITORIES

/** The pull requests' mocks on one fictional GitHub, to spy on. */
function fictionalGitHub() {
  const github = new MockGitHub()
  return {
    host: new MockPullRequestHost(github, instantClock),
    merger: new MockPullRequestMerger(github, instantClock),
  }
}

function openAt(
  repository: KnownRepository,
  number: number,
  pullRequests: PullRequestOverrides = {}
): void {
  renderWithPullRequests(repository, {
    path: pullRequestAddress(repository.path, number),
    pullRequests,
  })
}

async function mergeButton(): Promise<HTMLElement> {
  const panel = await screen.findByRole("region", {
    name: "Détail de la pull request",
  })
  return within(panel).findByRole("button", { name: "Merger…" })
}

async function openDialog(): Promise<HTMLElement> {
  await userEvent.click(await mergeButton())
  return screen.findByRole("dialog")
}

async function radio(dialog: HTMLElement, name: string): Promise<HTMLElement> {
  return within(dialog).findByRole("radio", { name })
}

function titleField(dialog: HTMLElement): HTMLElement {
  return within(dialog).getByRole("textbox", { name: "Titre du commit" })
}

function bodyField(dialog: HTMLElement): HTMLElement {
  return within(dialog).getByRole("textbox", { name: "Message" })
}

describe("Merge button", () => {
  it.each([48, 47])(
    "is enabled when GitHub would merge #%i",
    async (number) => {
      openAt(gitzourite, number)

      expect(await mergeButton()).toBeEnabled()
    }
  )

  it.each([
    [45, "C’est un brouillon"],
    [44, "Bloquée par la protection de branche"],
    [42, "La branche cible a avancé"],
    [40, "En conflit avec la branche cible"],
    [39, "GitHub calcule encore"],
  ])("is greyed on #%i, the section saying why", async (number, why) => {
    openAt(gitzourite, number)

    const button = await mergeButton()
    expect(button).toHaveAttribute("aria-disabled", "true")
    const panel = screen.getByRole("region", { name: "Merge" })
    expect(panel).toHaveTextContent(why)
  })

  it("is greyed on canopee #12, which conflicts", async () => {
    openAt(canopee, 12)

    expect(await mergeButton()).toHaveAttribute("aria-disabled", "true")
    expect(screen.getByRole("region", { name: "Merge" })).toHaveTextContent(
      "En conflit avec la branche cible"
    )
  })
})

describe("MergePullRequestDialog", () => {
  it("starts on a merge commit, its message as GitHub words it", async () => {
    openAt(gitzourite, 48)

    const dialog = await openDialog()

    expect(dialog).toHaveAccessibleName("Merger la pull request #48")
    expect(await radio(dialog, "Merge commit")).toBeChecked()
    expect(titleField(dialog)).toHaveValue(
      "Merge pull request #48 from feat/pull-requests"
    )
    expect(bodyField(dialog)).toHaveValue("Show pull requests in the sidebar")
    expect(
      within(dialog).getByRole("checkbox", {
        name: "Supprimer la branche distante feat/pull-requests",
      })
    ).not.toBeChecked()
    expect(
      within(dialog).getByRole("button", { name: "Merger #48" })
    ).toBeEnabled()
  })

  it("re-fills an untouched message on a switch of method, but keeps an edit", async () => {
    openAt(gitzourite, 48)
    const dialog = await openDialog()
    await radio(dialog, "Merge commit")

    await userEvent.click(within(dialog).getByRole("radio", { name: "Squash" }))
    expect(titleField(dialog)).toHaveValue(
      "Show pull requests in the sidebar (#48)"
    )
    expect(bodyField(dialog)).toHaveValue("")
    expect(
      within(dialog).getByRole("button", {
        name: "Squasher et merger #48",
      })
    ).toBeInTheDocument()

    await userEvent.clear(titleField(dialog))
    await userEvent.type(titleField(dialog), "Land the sidebar")
    await userEvent.click(
      within(dialog).getByRole("radio", { name: "Merge commit" })
    )

    expect(titleField(dialog)).toHaveValue("Land the sidebar")
    // The body was not touched: it follows the method.
    expect(bodyField(dialog)).toHaveValue("Show pull requests in the sidebar")
  })

  it("greys a method the repository disallows, with the reason", async () => {
    openAt(canopee, 11)
    const dialog = await openDialog()

    const merge = await radio(dialog, "Merge commit")
    expect(merge).toHaveAttribute("aria-disabled", "true")
    expect(merge).toHaveAccessibleDescription(
      "Désactivé dans les réglages du dépôt sur GitHub."
    )
    expect(within(dialog).getByRole("radio", { name: "Squash" })).toBeChecked()
    expect(titleField(dialog)).toHaveValue(
      "Keep the open tabs on restart (#11)"
    )
  })

  it("greys deleting a fork's branch, which is not this repository's", async () => {
    const { host, merger } = fictionalGitHub()
    const read = host.pullRequest.bind(host)
    // A fork's pull request GitHub would merge.
    vi.spyOn(host, "pullRequest").mockImplementation(
      async (repository, number) => ({
        ...(await read(repository, number)),
        mergeability: "clean",
      })
    )
    openAt(gitzourite, 44, { host, merger })
    const dialog = await openDialog()

    const remove = within(dialog).getByRole("checkbox", {
      name: "Supprimer la branche distante i18n/settings-de",
    })
    expect(remove).toHaveAttribute("aria-disabled", "true")
    expect(remove).toHaveAccessibleDescription(
      "Elle vient d’un fork : elle n’appartient pas à ce dépôt."
    )
  })

  it("refuses an empty title, on the field", async () => {
    const { host, merger } = fictionalGitHub()
    const merge = vi.spyOn(merger, "merge")
    openAt(gitzourite, 48, { host, merger })
    const dialog = await openDialog()
    await radio(dialog, "Merge commit")

    await userEvent.clear(titleField(dialog))
    await userEvent.type(titleField(dialog), "   {Enter}")

    expect(
      within(dialog).getByText("Le commit a besoin d’un titre.")
    ).toBeInTheDocument()
    expect(titleField(dialog)).toHaveAttribute("aria-invalid", "true")
    expect(
      within(dialog).getByRole("button", { name: "Merger #48" })
    ).toHaveAttribute("aria-disabled", "true")
    expect(merge).not.toHaveBeenCalled()
  })

  it("squashes, says so, and the pull request leaves the open list", async () => {
    openAt(gitzourite, 48)
    const list = await screen.findByRole("list", {
      name: "Pull requests ouvertes",
    })
    expect(
      await within(list).findByRole("button", { name: /^#48 / })
    ).toBeInTheDocument()
    const button = await mergeButton()
    const dialog = await openDialog()
    await userEvent.click(await radio(dialog, "Squash"))
    await userEvent.click(
      within(dialog).getByRole("checkbox", {
        name: "Supprimer la branche distante feat/pull-requests",
      })
    )

    await userEvent.click(
      within(dialog).getByRole("button", { name: "Squasher et merger #48" })
    )

    expect(
      await screen.findByText("Pull request #48 squashée et mergée.")
    ).toBeInTheDocument()
    expect(
      screen.getByText("Faites un fetch pour voir le merge dans l’historique.")
    ).toBeInTheDocument()
    await vi.waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
    })
    await vi.waitFor(() => {
      expect(
        within(list).queryByRole("button", { name: /^#48 / })
      ).not.toBeInTheDocument()
    })
    expect(screen.getByRole("region", { name: "Merge" })).toHaveTextContent(
      "Elle est déjà mergée."
    )
    // Greyed now, it still takes the keyboard back.
    expect(button).toHaveAttribute("aria-disabled", "true")
    expect(button).toHaveFocus()
  })

  it("says when the remote branch outlived the merge", async () => {
    const { host, merger } = fictionalGitHub()
    const merge = merger.merge.bind(merger)
    vi.spyOn(merger, "merge").mockImplementation(
      async (repository, request) => {
        const outcome = await merge(repository, request)
        return outcome.ok
          ? {
              ok: true,
              value: {
                ...outcome.value,
                sourceBranch: "not-deleted",
              } satisfies MergedPullRequest,
            }
          : outcome
      }
    )
    openAt(gitzourite, 48, { host, merger })
    const dialog = await openDialog()
    await radio(dialog, "Merge commit")
    await userEvent.click(
      within(dialog).getByRole("checkbox", {
        name: "Supprimer la branche distante feat/pull-requests",
      })
    )

    await userEvent.click(
      within(dialog).getByRole("button", { name: "Merger #48" })
    )

    expect(
      await screen.findByText("Pull request #48 mergée avec un merge commit.")
    ).toBeInTheDocument()
    expect(
      screen.getByText(
        "La branche distante feat/pull-requests n’a pas pu être supprimée : supprimez-la sur GitHub."
      )
    ).toBeInTheDocument()
  })

  it("shows it runs, and cannot be sent twice nor closed meanwhile", async () => {
    const { host, merger } = fictionalGitHub()
    const merge = merger.merge.bind(merger)
    let release = () => {}
    const sent = vi
      .spyOn(merger, "merge")
      .mockImplementation(async (repository, request) => {
        await new Promise<void>((resolve) => {
          release = resolve
        })
        return merge(repository, request)
      })
    openAt(gitzourite, 48, { host, merger })
    const dialog = await openDialog()
    await radio(dialog, "Merge commit")

    await userEvent.click(
      within(dialog).getByRole("button", { name: "Merger #48" })
    )
    const running = await within(dialog).findByRole("button", {
      name: "Merge de #48…",
    })
    expect(running).toHaveAttribute("aria-disabled", "true")
    await userEvent.click(running)
    await userEvent.keyboard("{Escape}")

    expect(sent).toHaveBeenCalledTimes(1)
    expect(screen.getByRole("dialog")).toBeInTheDocument()
    release()
    expect(
      await screen.findByText("Pull request #48 mergée avec un merge commit.")
    ).toBeInTheDocument()
  })

  it("offers to reload a pull request whose branch moved (canopee #11)", async () => {
    openAt(canopee, 11)
    const dialog = await openDialog()
    await radio(dialog, "Squash")

    await userEvent.click(
      within(dialog).getByRole("button", { name: "Squasher et merger #11" })
    )

    expect(
      await within(dialog).findByText(
        "Sa branche a reçu des commits depuis que vous l’avez ouverte : rechargez-la et relisez-les avant de merger."
      )
    ).toBeInTheDocument()
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Détails" })
    )
    expect(
      within(dialog).getByText(
        "Head branch was modified. Review and try the merge again."
      )
    ).toBeInTheDocument()
    expect(
      within(dialog).queryByRole("button", { name: "Squasher et merger #11" })
    ).not.toBeInTheDocument()

    await userEvent.click(
      within(dialog).getByRole("button", {
        name: "Recharger la pull request #11",
      })
    )
    await vi.waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
    })

    // Opened again, it merges the head now shown.
    const again = await openDialog()
    await radio(again, "Squash")
    await userEvent.click(
      within(again).getByRole("button", { name: "Squasher et merger #11" })
    )
    expect(
      await screen.findByText("Pull request #11 squashée et mergée.")
    ).toBeInTheDocument()
  })

  it("says GitHub refuses a pull request seen mergeable that conflicts, and the panel catches up", async () => {
    const { host, merger } = fictionalGitHub()
    const read = host.pullRequest.bind(host)
    const merge = merger.merge.bind(merger)
    // canopee #12 reads as mergeable until a merge is tried: GitHub had
    // not yet worked out that the target's last push conflicts with it.
    let tried = false
    vi.spyOn(host, "pullRequest").mockImplementation(
      async (repository, number) => {
        const detail = await read(repository, number)
        return tried ? detail : { ...detail, mergeability: "clean" }
      }
    )
    vi.spyOn(merger, "merge").mockImplementation((repository, request) => {
      tried = true
      return merge(repository, request)
    })
    openAt(canopee, 12, { host, merger })
    const dialog = await openDialog()
    await radio(dialog, "Squash")

    await userEvent.click(
      within(dialog).getByRole("button", { name: "Squasher et merger #12" })
    )

    expect(
      await within(dialog).findByText(
        "GitHub refuse de la merger : elle est en conflit, en brouillon, ou n’est pas encore mergeable."
      )
    ).toBeInTheDocument()
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Annuler" })
    )
    await vi.waitFor(() => {
      expect(screen.getByRole("region", { name: "Merge" })).toHaveTextContent(
        "En conflit avec la branche cible"
      )
    })
  })

  it("greys a method GitHub refused as disallowed once it reads the settings again", async () => {
    const { host, merger } = fictionalGitHub()
    // Settings read before a repository admin turned merge commits off.
    vi.spyOn(merger, "allowedMethods").mockResolvedValueOnce({
      merge: true,
      squash: true,
    })
    openAt(canopee, 11, { host, merger })
    const dialog = await openDialog()
    expect(await radio(dialog, "Merge commit")).toBeChecked()

    await userEvent.click(
      within(dialog).getByRole("button", { name: "Merger #11" })
    )

    expect(
      await within(dialog).findByText(
        "Le dépôt n’autorise plus cette méthode sur GitHub : choisissez-en une autre."
      )
    ).toBeInTheDocument()
    await vi.waitFor(() => {
      expect(
        within(dialog).getByRole("radio", { name: "Merge commit" })
      ).toHaveAttribute("aria-disabled", "true")
    })
    expect(within(dialog).getByRole("radio", { name: "Squash" })).toBeChecked()
  })

  it("says why a failing call failed, and merges on retry", async () => {
    const { host, merger } = fictionalGitHub()
    vi.spyOn(merger, "merge").mockRejectedValueOnce(
      new GatewayError("unavailable", {
        details: "Could not resolve host: api.github.com",
      })
    )
    openAt(gitzourite, 48, { host, merger })
    const dialog = await openDialog()
    await radio(dialog, "Merge commit")

    await userEvent.click(
      within(dialog).getByRole("button", { name: "Merger #48" })
    )

    const alert = await within(dialog).findByRole("alert")
    expect(alert).toHaveTextContent("La pull request n’a pas pu être mergée.")
    expect(alert).toHaveTextContent(
      "GitHub ne répond pas. Vérifiez la connexion, puis réessayez."
    )
    await userEvent.click(
      within(alert).getByRole("button", { name: "Détails" })
    )
    expect(alert).toHaveTextContent("Could not resolve host: api.github.com")

    await userEvent.click(
      within(alert).getByRole("button", { name: "Réessayer" })
    )
    expect(
      await screen.findByText("Pull request #48 mergée avec un merge commit.")
    ).toBeInTheDocument()
  })

  it("gives the keyboard back to the Merge button on close", async () => {
    openAt(gitzourite, 48)
    const button = await mergeButton()
    const dialog = await openDialog()
    await radio(dialog, "Merge commit")

    await userEvent.click(
      within(dialog).getByRole("button", { name: "Annuler" })
    )

    await vi.waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
    })
    expect(button).toHaveFocus()

    await userEvent.click(button)
    await screen.findByRole("dialog")
    await userEvent.keyboard("{Escape}")
    await vi.waitFor(() => {
      expect(button).toHaveFocus()
    })
  })
})

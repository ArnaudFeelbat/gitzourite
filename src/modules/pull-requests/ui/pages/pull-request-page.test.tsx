import { screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"

import { MOCK_REPOSITORIES } from "@/modules/repositories/infrastructure/mock/mock-machine"
import { instantClock } from "@/shared/infrastructure/mock/mock-clock"
import {
  ORIGIN_ELSEWHERE,
  pullRequestAddress,
  renderWithPullRequests,
} from "@/test/pull-requests"

import { MockGitHub } from "../../infrastructure/mock/mock-github"
import { MockPullRequestHost } from "../../infrastructure/mock/mock-pull-request-host"

const { gitzourite, canopee } = MOCK_REPOSITORIES

function openAt(number: number, file?: string) {
  renderWithPullRequests(gitzourite, {
    path: pullRequestAddress(gitzourite.path, number, file),
  })
}

async function overview(number: number): Promise<HTMLElement> {
  return screen.findByRole("article", { name: `Pull request #${number}` })
}

async function panel(): Promise<HTMLElement> {
  return screen.findByRole("region", { name: "Détail de la pull request" })
}

async function part(name: string): Promise<HTMLElement> {
  return within(await panel()).findByRole("region", { name })
}

describe("PullRequestPage", () => {
  it("shows what the pull request is, says and holds", async () => {
    openAt(48)

    const article = await overview(48)
    expect(
      within(article).getByRole("heading", {
        level: 1,
        name: "Show pull requests in the sidebar #48",
      })
    ).toBeInTheDocument()
    expect(article).toHaveTextContent(
      "camille-martin veut merger feat/pull-requests dans develop"
    )
    expect(within(article).getByText("Ouverte")).toBeInTheDocument()
    expect(
      within(article).getByRole("link", { name: "Voir sur GitHub" })
    ).toHaveAttribute("href", "https://github.com/vous/gitzourite/pull/48")
    // The description, as GitHub would render it.
    expect(within(article).getByRole("table")).toBeInTheDocument()
    expect(within(article).getAllByRole("checkbox")).toHaveLength(2)
    expect(
      await within(article).findByRole("heading", { name: "3 commits" })
    ).toBeInTheDocument()
    expect(
      within(article).getByText("Translate the sidebar")
    ).toBeInTheDocument()
  })

  it("says whether it can be merged, its checks and its reviews", async () => {
    openAt(48)

    expect(await part("Merge")).toHaveTextContent("Prête à merger.")
    const checks = await part("Checks")
    expect(
      await within(checks).findByText("Tous les checks passent.")
    ).toBeInTheDocument()
    expect(
      within(checks).getByRole("link", { name: "Ouvrir build" })
    ).toHaveAttribute("href", "https://ci.example.com/build")
    const reviews = await part("Reviews")
    expect(await within(reviews).findByText("Approuvée.")).toBeInTheDocument()
    expect(
      within(reviews).getByRole("img", { name: "A approuvé" })
    ).toBeInTheDocument()
    expect(within(reviews).getByText("lea-dubois")).toBeInTheDocument()
    expect(
      within(reviews).getByRole("img", { name: "Review attendue" })
    ).toBeInTheDocument()
  })

  it("names a fork, a draft and failing checks", async () => {
    openAt(44)

    expect(await overview(44)).toHaveTextContent("depuis un fork")
    expect(await part("Merge")).toHaveTextContent(
      "Bloquée : review ou check obligatoire manquant"
    )
    expect(
      await within(await part("Reviews")).findByText("Changements demandés.")
    ).toBeInTheDocument()
  })

  it("says GitHub is still working out the mergeability", async () => {
    openAt(39)

    expect(await part("Merge")).toHaveTextContent("Calcul en cours…")
    expect(
      await within(await part("Checks")).findByText("Aucun check.")
    ).toBeInTheDocument()
  })

  it("renders the description's markdown without its raw HTML", async () => {
    const github = new MockGitHub()
    const host = new MockPullRequestHost(github, instantClock)
    const read = host.pullRequest.bind(host)
    vi.spyOn(host, "pullRequest").mockImplementation(
      async (repository, number) => ({
        ...(await read(repository, number)),
        body: [
          "<script>window.injected = true</script>",
          '<img src="x" onerror="window.injected = true">',
          "**Bold** and [a link](https://example.com/doc).",
          "[unsafe](javascript:alert(1))",
        ].join("\n\n"),
      })
    )
    renderWithPullRequests(gitzourite, {
      path: pullRequestAddress(gitzourite.path, 48),
      pullRequests: { host },
    })

    const article = await overview(48)
    expect(within(article).getByText("Bold").tagName).toBe("STRONG")
    const link = within(article).getByRole("link", { name: "a link" })
    expect(link).toHaveAttribute("href", "https://example.com/doc")
    expect(link).toHaveAttribute("target", "_blank")
    expect(link).toHaveAttribute("rel", "noreferrer noopener")
    expect(
      within(article).getByText("unsafe").closest("[href^='javascript']")
    ).toBeNull()
    expect(article.querySelector("script, img")).toBeNull()
    expect(article).not.toHaveTextContent("window.injected")
  })

  it("lists the files it changes, and opens one's diff", async () => {
    openAt(48)
    const files = await within(await panel()).findByRole("heading", {
      name: /^4 fichiers modifiés/,
    })
    expect(files).toBeInTheDocument()

    await userEvent.click(
      within(await panel()).getByRole("button", {
        name: "Voir le diff de src/app/app-layout.tsx",
      })
    )

    const diff = await screen.findByRole("region", {
      name: "Diff de src/app/app-layout.tsx",
    })
    expect(within(diff).getByText("const width = 280")).toBeInTheDocument()
    expect(
      within(await panel()).getByRole("button", {
        name: "Voir le diff de src/app/app-layout.tsx",
      })
    ).toHaveAttribute("aria-current", "true")
  })

  it("says a binary file has no lines to show", async () => {
    openAt(48, "public/pull-request.png")

    expect(
      await screen.findByRole("heading", { name: "Fichier binaire" })
    ).toBeInTheDocument()
  })

  it("goes back from a file to the pull request, then to the graph, with Escape", async () => {
    openAt(48, "src/app/app-layout.tsx")
    await screen.findByRole("region", {
      name: "Diff de src/app/app-layout.tsx",
    })

    await userEvent.keyboard("{Escape}")
    expect(await overview(48)).toBeInTheDocument()

    await userEvent.keyboard("{Escape}")
    expect(
      await screen.findByRole("listbox", { name: "Historique des commits" })
    ).toBeInTheDocument()
  })

  it("says a file no longer in the pull request is gone", async () => {
    openAt(48, "src/removed.ts")

    expect(
      await screen.findByRole("heading", {
        name: "Fichier retiré de la pull request",
      })
    ).toBeInTheDocument()
  })

  it("says a pull request that does not exist does, with no retry", async () => {
    openAt(4040)

    expect(
      await screen.findByText("Introuvable, ou jeton sans accès.")
    ).toBeInTheDocument()
    expect(
      screen.queryByRole("button", { name: "Réessayer" })
    ).not.toBeInTheDocument()
  })

  it("says the repository is no longer on GitHub", async () => {
    renderWithPullRequests(gitzourite, {
      path: pullRequestAddress(gitzourite.path, 48),
      pullRequests: { origin: ORIGIN_ELSEWHERE },
    })

    expect(
      await screen.findByRole("heading", {
        name: "Ce dépôt n’est plus relié à GitHub",
      })
    ).toBeInTheDocument()
  })

  it("shows the graph for another repository's pull request", async () => {
    renderWithPullRequests(gitzourite, {
      path: pullRequestAddress(canopee.path, 12),
    })

    expect(
      await screen.findByRole("listbox", { name: "Historique des commits" })
    ).toBeInTheDocument()
  })

  it("closes with its detail panel, back to a graph with nothing selected", async () => {
    renderWithPullRequests(gitzourite, {
      path: `${pullRequestAddress(gitzourite.path, 48)}&repo=${encodeURIComponent(gitzourite.path)}&commit=${"0".repeat(40)}`,
    })
    await part("Merge")

    await userEvent.click(
      within(screen.getByRole("complementary", { name: "Détail" })).getByRole(
        "button",
        { name: "Fermer le détail" }
      )
    )

    const graph = await screen.findByRole("listbox", {
      name: "Historique des commits",
    })
    expect(
      screen.queryByRole("complementary", { name: "Détail" })
    ).not.toBeInTheDocument()
    await waitFor(() => {
      expect(graph).toHaveFocus()
    })
  })
})

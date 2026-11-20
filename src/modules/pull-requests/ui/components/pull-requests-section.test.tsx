import { screen, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"

import { MOCK_REPOSITORIES } from "@/modules/repositories/infrastructure/mock/mock-machine"
import { GatewayError } from "@/shared/application"
import { instantClock } from "@/shared/infrastructure/mock/mock-clock"
import {
  ORIGIN_ELSEWHERE,
  originOnGitHub,
  renderWithPullRequests,
} from "@/test/pull-requests"

import { MockGitHub } from "../../infrastructure/mock/mock-github"
import { MockGitHubAccount } from "../../infrastructure/mock/mock-github-account"
import { MockPullRequestHost } from "../../infrastructure/mock/mock-pull-request-host"

const { gitzourite, lanterne, brouillon } = MOCK_REPOSITORIES

async function section(): Promise<HTMLElement> {
  return screen.findByRole("region", { name: "Pull requests" })
}

async function list(): Promise<HTMLElement> {
  return screen.findByRole("list", { name: "Pull requests ouvertes" })
}

async function rowNames(): Promise<string[]> {
  return within(await list())
    .getAllByRole("button")
    .map((row) => row.getAttribute("aria-label") ?? "")
}

describe("PullRequestsSection", () => {
  it("lists the open pull requests, most recently updated first", async () => {
    renderWithPullRequests(gitzourite)

    expect(await rowNames()).toEqual([
      "#48 Show pull requests in the sidebar, par camille-martin, feat/pull-requests vers develop",
      "#47 Format dates with Intl in the commit detail, par lea-dubois, fix/dates vers develop",
      "#45 Rework the graph lanes, brouillon, par hugo-bernard, feat/graphe-lanes vers develop",
      "#44 Translate the settings dialog into German, par contributeur-externe, i18n/settings-de vers develop",
      "#42 Speed up the file watcher, par ines-moreau, feat/watcher vers develop",
      "#40 Rework the diff viewer, par noah-petit, feat/diff-viewer vers develop",
      "#39 Bump the dependencies, par un compte supprimé, chore/deps vers develop",
    ])
    expect(within(await section()).getByText("Brouillon")).toBeInTheDocument()
  })

  it("shows a skeleton while it reads", async () => {
    const host = new MockPullRequestHost(new MockGitHub(), instantClock)
    // GitHub never answers.
    vi.spyOn(host, "openPullRequests").mockReturnValue(
      new Promise(() => undefined)
    )
    renderWithPullRequests(gitzourite, { pullRequests: { host } })

    expect(
      await within(await section()).findByRole("status", {
        name: "Lecture des pull requests…",
      })
    ).toBeInTheDocument()
  })

  it("says when the repository has no origin", async () => {
    renderWithPullRequests(brouillon)

    expect(
      await within(await section()).findByText("Pas de remote origin.")
    ).toBeInTheDocument()
  })

  it("says when origin is not on github.com", async () => {
    renderWithPullRequests(gitzourite, {
      pullRequests: { origin: ORIGIN_ELSEWHERE },
    })

    expect(
      await screen.findByText(/origin n’est pas sur github\.com/)
    ).toBeInTheDocument()
  })

  it("says when the app holds no GitHub token, and offers to connect", async () => {
    const signedOut = new MockGitHub({ keychain: false })
    renderWithPullRequests(gitzourite, {
      pullRequests: {
        account: new MockGitHubAccount(signedOut, instantClock),
        host: new MockPullRequestHost(signedOut, instantClock),
      },
    })

    expect(await screen.findByText(/Aucun jeton GitHub/)).toBeInTheDocument()
    expect(
      within(await section()).getByRole("button", {
        name: "Se connecter à GitHub…",
      })
    ).toBeInTheDocument()
  })

  it("lists them on Refresh once signed in, without asking GitHub again after", async () => {
    const github = new MockGitHub({ keychain: false })
    const host = new MockPullRequestHost(github, instantClock)
    const open = vi.spyOn(host, "openPullRequests")
    renderWithPullRequests(gitzourite, {
      pullRequests: {
        account: new MockGitHubAccount(github, instantClock),
        host,
      },
    })
    await screen.findByText(/Aucun jeton GitHub/)
    const refresh = within(
      await screen.findByRole("toolbar", { name: "Actions du dépôt" })
    ).getByRole("button", { name: "Actualiser" })

    github.keepToken()
    await userEvent.click(refresh)
    expect(await list()).toBeInTheDocument()
    await userEvent.click(refresh)

    expect(open).toHaveBeenCalledTimes(1)
  })

  it("says when no pull request is open", async () => {
    renderWithPullRequests(gitzourite, {
      pullRequests: { origin: originOnGitHub("vous", "atelier") },
    })

    expect(
      await screen.findByText("Aucune pull request ouverte.")
    ).toBeInTheDocument()
  })

  it("says GitHub does not answer, and tries again", async () => {
    renderWithPullRequests(lanterne)

    const alert = await within(await section()).findByRole("status", {
      name: "Les pull requests n’ont pas pu être lues.",
    })
    expect(alert).toHaveTextContent("GitHub ne répond pas.")
    await userEvent.click(
      within(alert).getByRole("button", { name: "Détails" })
    )
    expect(
      await within(alert).findByText("Could not resolve host: api.github.com")
    ).toBeInTheDocument()
  })

  it("names GitHub's limit, then lists once a retry succeeds", async () => {
    const host = new MockPullRequestHost(new MockGitHub(), instantClock)
    const open = vi.spyOn(host, "openPullRequests")
    open.mockRejectedValueOnce(new GatewayError("rate-limited"))
    renderWithPullRequests(gitzourite, { pullRequests: { host } })

    expect(
      await screen.findByText(/Limite GitHub atteinte/)
    ).toBeInTheDocument()
    await userEvent.click(
      within(await section()).getByRole("button", { name: "Réessayer" })
    )

    expect(await list()).toBeInTheDocument()
    expect(open).toHaveBeenCalledTimes(2)
  })

  it("is one Tab stop, walked with the arrows, Home and End", async () => {
    renderWithPullRequests(gitzourite)
    const rows = within(await list()).getAllByRole("button")
    expect(rows.filter((row) => row.tabIndex === 0)).toHaveLength(1)
    rows[0]?.focus()

    await userEvent.keyboard("{ArrowDown}")
    expect(rows[1]).toHaveFocus()
    await userEvent.keyboard("{End}")
    expect(rows.at(-1)).toHaveFocus()
    await userEvent.keyboard("{ArrowDown}")
    expect(rows.at(-1)).toHaveFocus()
    await userEvent.keyboard("{Home}")
    expect(rows[0]).toHaveFocus()
    await userEvent.keyboard("{ArrowUp}")
    expect(rows[0]).toHaveFocus()
  })

  it("opens the pull request focused with Enter, and marks it", async () => {
    renderWithPullRequests(gitzourite)
    const rows = within(await list()).getAllByRole("button")
    rows[0]?.focus()

    await userEvent.keyboard("{ArrowDown}{Enter}")

    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: "Format dates with Intl in the commit detail #47",
      })
    ).toBeInTheDocument()
    expect(rows[1]).toHaveAttribute("aria-current", "true")
  })

  it("folds the list away from its heading, and opens it again", async () => {
    renderWithPullRequests(gitzourite)
    await list()
    const heading = within(await section()).getByRole("button", {
      name: "Pull requests",
    })
    expect(heading).toHaveAttribute("aria-expanded", "true")

    await userEvent.click(heading)

    expect(heading).toHaveAttribute("aria-expanded", "false")
    expect(
      screen.queryByRole("list", { name: "Pull requests ouvertes" })
    ).not.toBeInTheDocument()
    expect(await section()).toBeInTheDocument()

    await userEvent.click(heading)

    expect(heading).toHaveAttribute("aria-expanded", "true")
    expect(await list()).toBeInTheDocument()
  })

  it("folds and opens from the keyboard", async () => {
    renderWithPullRequests(gitzourite)
    await list()
    const heading = within(await section()).getByRole("button", {
      name: "Pull requests",
    })
    heading.focus()

    await userEvent.keyboard("{Enter}")
    expect(heading).toHaveAttribute("aria-expanded", "false")
    expect(
      screen.queryByRole("list", { name: "Pull requests ouvertes" })
    ).not.toBeInTheDocument()

    await userEvent.keyboard(" ")
    expect(heading).toHaveAttribute("aria-expanded", "true")
    expect(await list()).toBeInTheDocument()
  })

  it("hides why nothing is listed too while folded", async () => {
    renderWithPullRequests(brouillon)
    await screen.findByText("Pas de remote origin.")

    await userEvent.click(
      within(await section()).getByRole("button", { name: "Pull requests" })
    )

    expect(screen.queryByText("Pas de remote origin.")).not.toBeInTheDocument()
  })
})

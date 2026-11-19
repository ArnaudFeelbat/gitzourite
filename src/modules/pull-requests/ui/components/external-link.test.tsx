import { screen, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, describe, expect, it, vi } from "vitest"

import { MOCK_REPOSITORIES } from "@/modules/repositories/infrastructure/mock/mock-machine"
import { GatewayError } from "@/shared/application"
import { instantClock } from "@/shared/infrastructure/mock/mock-clock"
import {
  pullRequestAddress,
  renderWithPullRequests,
} from "@/test/pull-requests"

import type { WebPages } from "../../application/ports/web-pages"
import { MockWebPages } from "../../infrastructure/mock/mock-web-pages"

const { gitzourite } = MOCK_REPOSITORIES
const PULL_REQUEST_48 = "https://github.com/vous/gitzourite/pull/48"

const cleanups: (() => void)[] = []

afterEach(() => {
  cleanups.splice(0).forEach((cleanup) => {
    cleanup()
  })
})

/** Whether the last click that reached the document had its default stopped. */
function watchClicks(): () => boolean | null {
  let prevented: boolean | null = null
  const listener = (event: MouseEvent) => {
    prevented = event.defaultPrevented
  }
  document.addEventListener("click", listener)
  cleanups.push(() => {
    document.removeEventListener("click", listener)
  })
  return () => prevented
}

async function showPullRequest48(webPages: WebPages): Promise<HTMLElement> {
  renderWithPullRequests(gitzourite, {
    path: pullRequestAddress(gitzourite.path, 48),
    pullRequests: { webPages },
  })
  return screen.findByRole("article", { name: "Pull request #48" })
}

describe("ExternalLink", () => {
  it("opens its page in the browser on a click, leaving the window where it is", async () => {
    const pages = new MockWebPages(instantClock)
    const article = await showPullRequest48(pages)
    const prevented = watchClicks()

    await userEvent.click(
      within(article).getByRole("link", { name: "Voir sur GitHub" })
    )

    await vi.waitFor(() => {
      expect(pages.opened).toEqual([PULL_REQUEST_48])
    })
    expect(prevented()).toBe(true)
    expect(article).toBeInTheDocument()
  })

  it("opens its page on Enter", async () => {
    const pages = new MockWebPages(instantClock)
    const article = await showPullRequest48(pages)
    const prevented = watchClicks()
    const link = within(article).getByRole("link", { name: "Voir sur GitHub" })

    link.focus()
    await userEvent.keyboard("{Enter}")

    await vi.waitFor(() => {
      expect(pages.opened).toEqual([PULL_REQUEST_48])
    })
    expect(prevented()).toBe(true)
  })

  it("opens a link of the description the same way", async () => {
    const pages = new MockWebPages(instantClock)
    const article = await showPullRequest48(pages)
    const prevented = watchClicks()
    const link = within(article).getByRole("link", { name: "design notes" })

    expect(link).toHaveAttribute(
      "href",
      "https://github.com/vous/gitzourite/discussions/12"
    )
    await userEvent.click(link)

    await vi.waitFor(() => {
      expect(pages.opened).toEqual([
        "https://github.com/vous/gitzourite/discussions/12",
      ])
    })
    expect(prevented()).toBe(true)
  })

  it("says in a toast why the page did not open", async () => {
    const refusing: WebPages = {
      open: () => Promise.reject(new GatewayError("rejected")),
    }
    const article = await showPullRequest48(refusing)

    await userEvent.click(
      within(article).getByRole("link", { name: "Voir sur GitHub" })
    )

    expect(
      await screen.findByText("Le lien n’a pas pu s’ouvrir.")
    ).toBeInTheDocument()
    expect(
      screen.getByText("GitZourite n’ouvre que les liens https://.")
    ).toBeInTheDocument()
  })
})

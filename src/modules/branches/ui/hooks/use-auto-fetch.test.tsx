import { act, screen, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { MOCK_REPOSITORIES } from "@/modules/repositories/infrastructure/mock/mock-machine"
import type { KnownRepository } from "@/modules/repositories/domain/repository"
import { GatewayError } from "@/shared/application"
import type { MockEnvironment } from "@/shared/infrastructure/mock/mock-environment"
import { giveElementsASize } from "@/test/history"
import { instantMocks, renderApp } from "@/test/render-app"
import { instantRepositories, known } from "@/test/repositories"

import type { BranchCatalog } from "../../application/ports/branch-catalog"
import type { RemoteSync } from "../../application/ports/remote-sync"
import { AUTO_FETCH_INTERVAL_MS } from "../../domain/auto-fetch"
import { MockBranchCatalog } from "../../infrastructure/mock/mock-branch-catalog"
import { MockRemoteSync } from "../../infrastructure/mock/mock-remote-sync"

const { gitzourite, lanterne } = MOCK_REPOSITORIES

/** The world's remotes, with every fetch counted through `fetches`. */
function countedRemotes(mocks: MockEnvironment) {
  const remotes = new MockRemoteSync(mocks.world, mocks.clock)
  return { remotes, fetches: vi.spyOn(remotes, "fetch") }
}

/** The world's branches, as a repository with no remote would list them. */
function localOnly(mocks: MockEnvironment): BranchCatalog {
  const catalog = new MockBranchCatalog(mocks.world, mocks.clock)
  return {
    list: async (repository) => {
      const list = await catalog.list(repository)
      return {
        local: list.local.map((branch) => ({ ...branch, upstream: null })),
        remote: [],
      }
    },
  }
}

function renderWith(
  repository: KnownRepository,
  remotes: RemoteSync,
  mocks: MockEnvironment,
  catalog?: BranchCatalog
): void {
  giveElementsASize()
  renderApp(
    "/",
    {
      repositories: instantRepositories({
        kept: {
          tabs: [known(repository)],
          activePath: repository.path,
          recents: [],
        },
      }),
      branches: catalog === undefined ? { remotes } : { remotes, catalog },
    },
    mocks
  )
}

async function tree(): Promise<HTMLElement> {
  return screen.findByRole("tree", { name: "Branches" })
}

async function elapse(milliseconds: number): Promise<void> {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(milliseconds)
  })
}

let visibility: DocumentVisibilityState = "visible"

function show(state: DocumentVisibilityState): void {
  visibility = state
  act(() => {
    document.dispatchEvent(new Event("visibilitychange"))
  })
}

describe("useAutoFetch", () => {
  beforeEach(() => {
    // Time runs on by itself too, so Testing Library's waits still poll.
    vi.useFakeTimers({ shouldAdvanceTime: true })
    visibility = "visible"
    vi.spyOn(document, "visibilityState", "get").mockImplementation(
      () => visibility
    )
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it("fetches the repository shown once a minute, silently, and shows what came in", async () => {
    const mocks = instantMocks()
    const { remotes, fetches } = countedRemotes(mocks)
    renderWith(gitzourite, remotes, mocks)
    await within(await tree()).findByRole("treeitem", {
      name: /^fix\/cherry-pick/,
    })
    expect(fetches).not.toHaveBeenCalled()

    await elapse(AUTO_FETCH_INTERVAL_MS)

    expect(fetches).toHaveBeenCalledTimes(1)
    expect(fetches).toHaveBeenCalledWith(gitzourite.path)
    expect(
      await within(await tree()).findByRole("treeitem", {
        name: "fix/cherry-pick, 1 commit à pousser, 1 commit à tirer",
      })
    ).toBeInTheDocument()
    expect(screen.queryByText("Fetch terminé.")).not.toBeInTheDocument()

    await elapse(AUTO_FETCH_INTERVAL_MS)

    expect(fetches).toHaveBeenCalledTimes(2)
  })

  it("waits while the window is hidden, and fetches once shown if a minute went by", async () => {
    const mocks = instantMocks()
    const { remotes, fetches } = countedRemotes(mocks)
    renderWith(gitzourite, remotes, mocks)
    await tree()

    show("hidden")
    await elapse(3 * AUTO_FETCH_INTERVAL_MS)
    expect(fetches).not.toHaveBeenCalled()

    show("visible")
    await elapse(0)

    expect(fetches).toHaveBeenCalledTimes(1)
  })

  it("never sends a fetch while another runs, and shows it running on the toolbar", async () => {
    const mocks = instantMocks()
    const { remotes, fetches } = countedRemotes(mocks)
    // A fetch that never ends.
    fetches.mockReturnValue(new Promise(() => undefined))
    renderWith(gitzourite, remotes, mocks)
    await tree()

    await elapse(3 * AUTO_FETCH_INTERVAL_MS)

    expect(fetches).toHaveBeenCalledTimes(1)
    const toolbar = await screen.findByRole("toolbar", {
      name: "Actions du dépôt",
    })
    expect(
      within(toolbar).getByRole("button", { name: "Fetch" })
    ).toHaveAttribute("aria-disabled", "true")
  })

  it("says nothing when the remote cannot be reached, and tries again a minute later", async () => {
    const mocks = instantMocks()
    const { remotes, fetches } = countedRemotes(mocks)
    renderWith(lanterne, remotes, mocks)
    await tree()

    await elapse(AUTO_FETCH_INTERVAL_MS)
    expect(fetches).toHaveBeenCalledTimes(1)
    await elapse(AUTO_FETCH_INTERVAL_MS / 2)

    expect(
      screen.queryByText("Dépôt distant injoignable.")
    ).not.toBeInTheDocument()
    expect(fetches).toHaveBeenCalledTimes(1)
    await elapse(AUTO_FETCH_INTERVAL_MS / 2)
    expect(fetches).toHaveBeenCalledTimes(2)
  })

  it("keeps the window as it is when the fetch itself fails", async () => {
    const mocks = instantMocks()
    const { remotes, fetches } = countedRemotes(mocks)
    fetches.mockRejectedValue(
      new GatewayError("failed", { details: "fatal: git died" })
    )
    renderWith(gitzourite, remotes, mocks)
    await tree()

    await elapse(AUTO_FETCH_INTERVAL_MS)

    expect(fetches).toHaveBeenCalledTimes(1)
    expect(await tree()).toBeInTheDocument()
    expect(screen.queryByText(/fatal: git died/)).not.toBeInTheDocument()
  })

  it("does not fetch a repository with no remote", async () => {
    const mocks = instantMocks()
    const { remotes, fetches } = countedRemotes(mocks)
    renderWith(gitzourite, remotes, mocks, localOnly(mocks))
    await within(await tree()).findByRole("treeitem", { name: "main" })

    await elapse(2 * AUTO_FETCH_INTERVAL_MS)

    expect(fetches).not.toHaveBeenCalled()
  })
})

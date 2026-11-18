import { screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it } from "vitest"

import type { RepositoryPath } from "@/modules/repositories"
import { MOCK_REPOSITORIES } from "@/modules/repositories/infrastructure/mock/mock-machine"
import { GatewayError } from "@/shared/application"
import type { MockEnvironment } from "@/shared/infrastructure/mock/mock-environment"
import { giveElementsASize } from "@/test/history"
import { instantMocks, renderApp } from "@/test/render-app"
import { instantRepositories, known } from "@/test/repositories"

import type {
  RepositoryWatcher,
  StopWatching,
} from "../../application/ports/repository-watcher"
import type { WorkingCopyOverrides } from "../../composition"

const { canopee, gitzourite } = MOCK_REPOSITORIES

/** Records which repositories are watched now. */
class RecordingWatcher implements RepositoryWatcher {
  readonly watched = new Set<RepositoryPath>()

  watch(repository: RepositoryPath): Promise<StopWatching> {
    this.watched.add(repository)
    return Promise.resolve(() => {
      this.watched.delete(repository)
      return Promise.resolve()
    })
  }
}

/** Fails as Rust does for a folder it cannot watch. */
const refusingWatcher: RepositoryWatcher = {
  watch: () =>
    Promise.reject(
      new GatewayError("failed", { details: "too many open files" })
    ),
}

function renderTabs(
  mocks: MockEnvironment = instantMocks(),
  workingCopy: WorkingCopyOverrides = {}
) {
  giveElementsASize()
  renderApp(
    "/",
    {
      repositories: instantRepositories({
        kept: {
          tabs: [known(canopee), known(gitzourite)],
          activePath: canopee.path,
          recents: [],
        },
      }),
      workingCopy,
    },
    mocks
  )
}

async function graph(): Promise<HTMLElement> {
  return screen.findByRole("listbox", { name: "Historique des commits" })
}

describe("RepositoryWatchers", () => {
  it("reads the repository shown again when it changes outside the app", async () => {
    const mocks = instantMocks()
    renderTabs(mocks)
    await within(await graph()).findByRole("option", {
      name: "// WIP 8 fichiers modifiés",
    })

    mocks.world.repository(canopee.path).workTree.write({
      status: "untracked",
      path: "écrit dans l’éditeur.md",
      oldPath: null,
      diff: { kind: "text", hunks: [], truncated: false },
    })
    mocks.world.changedOutside(canopee.path)

    expect(
      await within(await graph()).findByRole("option", {
        name: "// WIP 9 fichiers modifiés",
      })
    ).toBeInTheDocument()
  })

  it("watches every open tab, and stops with the tab", async () => {
    const watcher = new RecordingWatcher()
    renderTabs(instantMocks(), { watcher })
    await waitFor(() => {
      expect([...watcher.watched].sort()).toEqual(
        [canopee.path, gitzourite.path].sort()
      )
    })

    await userEvent.click(
      await screen.findByRole("button", { name: "Fermer gitzourite" })
    )

    await waitFor(() => {
      expect([...watcher.watched]).toEqual([canopee.path])
    })
  })

  it("says when a repository cannot be watched, and carries on", async () => {
    renderTabs(instantMocks(), { watcher: refusingWatcher })

    expect(
      await screen.findByText(
        /^Les changements faits hors de GitZourite dans canopee/
      )
    ).toBeInTheDocument()
    expect(await graph()).toBeInTheDocument()
  })
})

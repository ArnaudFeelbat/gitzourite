import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { beforeEach, describe, expect, it, vi } from "vitest"

import { MOCK_REPOSITORIES } from "@/modules/repositories/infrastructure/mock/mock-machine"
import { giveElementsASize } from "@/test/history"
import { renderApp } from "@/test/render-app"
import { instantRepositories, known } from "@/test/repositories"

import { parseCommitSha, type CommitSummary } from "../../domain/commit"
import {
  LANE_WIDTH,
  MAX_AUTO_LANES,
  type GraphWidth,
} from "../../domain/graph-width"
import type { GraphLayout } from "../../domain/lane-layout"
import { MockGraphPreferences } from "../../infrastructure/mock/mock-graph-preferences"
import type { GraphWidthSetting } from "../hooks/use-graph-width"
import { CommitList } from "./commit-list"

const LANES = 20
const AUTO_PIXELS = MAX_AUTO_LANES * LANE_WIDTH

function commit(digit: number): CommitSummary {
  const sha = parseCommitSha(String(digit).repeat(40))
  if (sha === null) throw new Error("fixture")
  const signature = {
    name: "Léa Dubois",
    email: "lea@example.com",
    date: new Date(Date.UTC(2025, 1, 5, 9, digit)),
  }
  return {
    sha,
    parents: [],
    author: signature,
    committer: signature,
    subject: `Commit ${String(digit)}`,
    kind: "commit",
  }
}

/** A history `lanes` wide; its rows' lanes do not matter here. */
function wide(lanes: number): GraphLayout {
  return { columns: lanes, rows: [] }
}

function renderList(
  layout: GraphLayout | null,
  width: GraphWidth = { kind: "auto" }
) {
  const change = vi.fn<GraphWidthSetting["change"]>()
  render(
    <CommitList
      commits={[1, 2, 3].map(commit)}
      layout={layout}
      tips={new Map()}
      selected={null}
      onSelect={() => undefined}
      focusRequest={null}
      nextPage={{
        exists: false,
        loading: false,
        failed: false,
        load: () => undefined,
      }}
      graphWidth={{ width, change }}
    />
  )
  return change
}

function handle(): HTMLElement {
  return screen.getByRole("separator", { name: "Largeur du graphe" })
}

/** The width the rows draw their graph at. */
function graphWidths(): readonly string[] {
  return screen
    .getAllByRole("option")
    .map((row) => row.querySelector("svg")?.getAttribute("width") ?? "")
}

beforeEach(() => {
  giveElementsASize()
  // jsdom does not capture pointers.
  Object.defineProperty(HTMLElement.prototype, "setPointerCapture", {
    value: () => undefined,
    configurable: true,
  })
})

describe("GraphWidthHandle", () => {
  it("is left out while the graph has one lane to show", () => {
    renderList(null)

    expect(screen.queryByRole("separator")).not.toBeInTheDocument()
  })

  it("shows the width the graph is drawn at", () => {
    renderList(wide(LANES), { kind: "set", pixels: 200 })

    expect(handle()).toHaveAttribute("aria-valuenow", "200")
    expect(handle()).toHaveAttribute(
      "aria-valuemax",
      String(LANES * LANE_WIDTH)
    )
    expect(graphWidths()).toEqual(["200", "200", "200"])
  })

  it("widens the graph by a lane with the right arrow", async () => {
    const change = renderList(wide(LANES))
    handle().focus()

    await userEvent.keyboard("{ArrowRight}")

    expect(change).toHaveBeenCalledWith({
      kind: "set",
      pixels: AUTO_PIXELS + LANE_WIDTH,
    })
  })

  it("goes to every lane with End, and to one with Home", async () => {
    const change = renderList(wide(LANES))
    handle().focus()

    await userEvent.keyboard("{End}")
    await userEvent.keyboard("{Home}")

    expect(change.mock.calls).toEqual([
      [{ kind: "set", pixels: LANES * LANE_WIDTH }],
      [{ kind: "set", pixels: LANE_WIDTH }],
    ])
  })

  it("fits the graph to its lanes again on a double click", async () => {
    const change = renderList(wide(LANES), { kind: "set", pixels: 40 })

    await userEvent.dblClick(handle())

    expect(change).toHaveBeenLastCalledWith({ kind: "auto" })
  })

  it("follows a drag, and keeps the width where it ends", () => {
    const change = renderList(wide(LANES))

    fireEvent.pointerDown(handle(), { button: 0, clientX: 300, pointerId: 1 })
    fireEvent.pointerMove(handle(), { clientX: 350, pointerId: 1 })

    expect(graphWidths()).toEqual(Array(3).fill(String(AUTO_PIXELS + 50)))
    expect(change).not.toHaveBeenCalled()

    fireEvent.pointerUp(handle(), { clientX: 350, pointerId: 1 })

    expect(change).toHaveBeenCalledWith({
      kind: "set",
      pixels: AUTO_PIXELS + 50,
    })
  })

  it("keeps room for the subject however far it is dragged", () => {
    giveElementsASize(400)
    const change = renderList(wide(LANES))

    fireEvent.pointerDown(handle(), { button: 0, clientX: 0, pointerId: 1 })
    fireEvent.pointerMove(handle(), { clientX: 1000, pointerId: 1 })
    fireEvent.pointerUp(handle(), { clientX: 1000, pointerId: 1 })

    // The list's width, less the gap, padding and least subject; the ref
    // column has no width in jsdom.
    expect(change).toHaveBeenCalledWith({ kind: "set", pixels: 400 - 184 })
  })
})

describe("The graph's width in the history", () => {
  const { gitzourite } = MOCK_REPOSITORIES

  function renderHistory(preferences: MockGraphPreferences) {
    renderApp(
      `/?${new URLSearchParams({ repo: gitzourite.path }).toString()}`,
      {
        repositories: instantRepositories({
          kept: {
            tabs: [known(gitzourite)],
            activePath: gitzourite.path,
            recents: [],
          },
        }),
        history: { preferences },
      }
    )
  }

  it("is the one kept from the last launch", async () => {
    renderHistory(new MockGraphPreferences({ kind: "set", pixels: LANE_WIDTH }))

    expect(
      await screen.findByRole("separator", { name: "Largeur du graphe" })
    ).toHaveAttribute("aria-valuenow", String(LANE_WIDTH))
  })

  it("is kept for the next launch once changed", async () => {
    const preferences = new MockGraphPreferences()
    renderHistory(preferences)
    const separator = await screen.findByRole("separator", {
      name: "Largeur du graphe",
    })
    separator.focus()

    await userEvent.keyboard("{Home}")

    await waitFor(async () => {
      expect(await preferences.loadGraphWidth()).toEqual({
        kind: "set",
        pixels: LANE_WIDTH,
      })
    })
    expect(separator).toHaveAttribute("aria-valuenow", String(LANE_WIDTH))
  })
})

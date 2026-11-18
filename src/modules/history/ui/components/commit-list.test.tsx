import { fireEvent, render, screen } from "@testing-library/react"
import { createElement } from "react"
import { describe, expect, it, vi } from "vitest"

import { giveElementsASize } from "@/test/history"

import {
  parseCommitSha,
  type CommitSha,
  type CommitSummary,
} from "../../domain/commit"
import { CommitList, type NextPage } from "./commit-list"

const NO_NEXT_PAGE: NextPage = {
  exists: false,
  loading: false,
  failed: false,
  load: () => undefined,
}

function sha(digit: number): CommitSha {
  const parsed = parseCommitSha(String(digit).repeat(40))
  if (parsed === null) {
    throw new Error(`not a sha: ${String(digit)}`)
  }
  return parsed
}

function commit(digit: number): CommitSummary {
  const signature = {
    name: "Léa Dubois",
    email: "lea@example.com",
    date: new Date(Date.UTC(2025, 1, 5, 9, digit)),
  }
  return {
    sha: sha(digit),
    parents: [],
    author: signature,
    committer: signature,
    subject: `Commit ${String(digit)}`,
  }
}

const COMMITS = [1, 2, 3, 4, 5].map(commit)

const WIP = {
  id: "wip",
  repository: "/Users/vous/Projets/canopee",
  inGraph: true,
  title: "// WIP",
  summary: "3 changed files",
  detailPanel: createElement("p", null, "staging"),
}

describe("CommitList", () => {
  it("moves from the last row it asked for when keys outrun the selection", () => {
    giveElementsASize()
    const onSelect = vi.fn()
    // The selection comes back through the address a render later: until
    // then the list is still told the first commit is selected.
    render(
      <CommitList
        commits={COMMITS}
        layout={null}
        labels={new Map()}
        selected={sha(1)}
        onSelect={onSelect}
        autoFocus={false}
        nextPage={NO_NEXT_PAGE}
      />
    )
    const list = screen.getByRole("listbox")

    fireEvent.keyDown(list, { key: "ArrowDown" })
    fireEvent.keyDown(list, { key: "ArrowDown" })
    fireEvent.keyDown(list, { key: "ArrowDown" })

    expect(onSelect.mock.calls).toEqual([[sha(2)], [sha(3)], [sha(4)]])
  })

  it("keeps the last row asked for while the address shows an older one", () => {
    giveElementsASize()
    const onSelect = vi.fn()
    const props = {
      commits: COMMITS,
      layout: null,
      labels: new Map(),
      onSelect,
      autoFocus: false,
      nextPage: NO_NEXT_PAGE,
    }
    const { rerender } = render(<CommitList {...props} selected={sha(1)} />)
    fireEvent.keyDown(screen.getByRole("listbox"), { key: "ArrowDown" })
    fireEvent.keyDown(screen.getByRole("listbox"), { key: "ArrowDown" })
    // Only the first of the two navigations has landed.
    rerender(<CommitList {...props} selected={sha(2)} />)

    fireEvent.keyDown(screen.getByRole("listbox"), { key: "ArrowDown" })

    expect(onSelect).toHaveBeenLastCalledWith(sha(4))
  })

  it("forgets the burst once the address has caught up", () => {
    giveElementsASize()
    const onSelect = vi.fn()
    const props = {
      commits: COMMITS,
      layout: null,
      labels: new Map(),
      onSelect,
      autoFocus: false,
      nextPage: NO_NEXT_PAGE,
    }
    const { rerender } = render(<CommitList {...props} selected={sha(1)} />)
    fireEvent.keyDown(screen.getByRole("listbox"), { key: "ArrowDown" })
    fireEvent.keyDown(screen.getByRole("listbox"), { key: "ArrowDown" })
    rerender(<CommitList {...props} selected={sha(3)} />)
    // A parent link selects a commit the burst went through.
    rerender(<CommitList {...props} selected={sha(2)} />)

    fireEvent.keyDown(screen.getByRole("listbox"), { key: "ArrowDown" })

    expect(onSelect).toHaveBeenLastCalledWith(sha(3))
  })

  it("moves from a selection changed elsewhere", () => {
    giveElementsASize()
    const onSelect = vi.fn()
    const props = {
      commits: COMMITS,
      layout: null,
      labels: new Map(),
      onSelect,
      autoFocus: false,
      nextPage: NO_NEXT_PAGE,
    }
    const { rerender } = render(<CommitList {...props} selected={sha(1)} />)
    fireEvent.keyDown(screen.getByRole("listbox"), { key: "ArrowDown" })
    // A parent link in the detail panel selects another commit.
    rerender(<CommitList {...props} selected={sha(4)} />)

    fireEvent.keyDown(screen.getByRole("listbox"), { key: "ArrowUp" })

    expect(onSelect).toHaveBeenLastCalledWith(sha(3))
  })

  it("lists the pinned rows above the commits, as options of one list", () => {
    giveElementsASize()
    render(
      <CommitList
        commits={COMMITS}
        layout={null}
        labels={new Map()}
        selected={null}
        onSelect={vi.fn()}
        autoFocus={false}
        nextPage={NO_NEXT_PAGE}
        pinnedRows={[WIP]}
        selectedPinned="wip"
        onSelectPinned={vi.fn()}
      />
    )

    const options = screen.getAllByRole("option")
    expect(options[0]).toHaveAccessibleName("// WIP 3 changed files")
    expect(options[0]).toHaveAttribute("aria-selected", "true")
    expect(options[1]).toHaveTextContent(/Commit 1/)
  })

  it("moves between a pinned row and the commits with the arrow keys", () => {
    giveElementsASize()
    const onSelect = vi.fn()
    const onSelectPinned = vi.fn()
    const props = {
      commits: COMMITS,
      layout: null,
      labels: new Map(),
      onSelect,
      autoFocus: false,
      nextPage: NO_NEXT_PAGE,
      pinnedRows: [WIP],
      onSelectPinned,
    }
    const { rerender } = render(
      <CommitList {...props} selected={null} selectedPinned="wip" />
    )

    fireEvent.keyDown(screen.getByRole("listbox"), { key: "ArrowDown" })
    rerender(<CommitList {...props} selected={sha(1)} selectedPinned={null} />)
    fireEvent.keyDown(screen.getByRole("listbox"), { key: "ArrowUp" })

    expect(onSelect.mock.calls).toEqual([[sha(1)]])
    expect(onSelectPinned.mock.calls).toEqual([["wip"]])
  })

  it("selects a pinned row on click", () => {
    giveElementsASize()
    const onSelectPinned = vi.fn()
    render(
      <CommitList
        commits={COMMITS}
        layout={null}
        labels={new Map()}
        selected={sha(2)}
        onSelect={vi.fn()}
        autoFocus={false}
        nextPage={NO_NEXT_PAGE}
        pinnedRows={[WIP]}
        onSelectPinned={onSelectPinned}
      />
    )

    fireEvent.click(screen.getAllByRole("option")[0] ?? document.body)

    expect(onSelectPinned).toHaveBeenCalledWith("wip")
  })
})

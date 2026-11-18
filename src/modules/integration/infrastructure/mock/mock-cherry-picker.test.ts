import { describe, expect, it } from "vitest"

import { instantClock } from "@/shared/infrastructure/mock/mock-clock"
import {
  MockGitWorld,
  type MockGitRepository,
} from "@/shared/infrastructure/mock/mock-git-world"
import { fictionalRepository } from "@/test/branches"
import { commitSha, commitsHeadLacks } from "@/test/integration"

import { describeCherryPickerContract } from "../../application/ports/cherry-picker.contract"
import { MockCherryPicker } from "./mock-cherry-picker"
import { stopsWhenPicked } from "./mock-integration"

const GITZOURITE = fictionalRepository("gitzourite")
const CANOPEE = fictionalRepository("canopee")
const LANTERNE = fictionalRepository("lanterne")
const NOW = new Date("2026-03-02T10:00:00Z")

/** Commits HEAD lacks that apply cleanly, newest first. */
function cleanPicks(repository: MockGitRepository) {
  return commitsHeadLacks(repository).filter(
    (commit) => !stopsWhenPicked(commit)
  )
}

function first<Value>(values: readonly Value[]): Value {
  const [value] = values
  if (value === undefined) throw new Error("fixture")
  return value
}

describeCherryPickerContract(() => {
  const world = new MockGitWorld()
  const repository = world.repository(GITZOURITE)
  const head = repository.headSha ?? ""
  const held = repository.commits.filter(({ sha }) =>
    repository.isAncestor(sha, head)
  )
  return {
    picker: new MockCherryPicker(world, instantClock, () => NOW),
    repository: GITZOURITE,
    clean: cleanPicks(repository)
      .slice(0, 2)
      .map(({ sha }) => commitSha(sha)),
    conflicting: commitSha(
      first(commitsHeadLacks(repository).filter(stopsWhenPicked)).sha
    ),
    applied: commitSha(
      first(held.filter(({ parents }) => parents.length === 1)).sha
    ),
    merge: commitSha(
      first(held.filter(({ parents }) => parents.length > 1)).sha
    ),
    busy: {
      repository: LANTERNE,
      commit: commitSha(first(cleanPicks(world.repository(LANTERNE))).sha),
    },
    dirty: {
      repository: CANOPEE,
      commit: commitSha(first(cleanPicks(world.repository(CANOPEE))).sha),
    },
  }
})

describe("MockCherryPicker", () => {
  function setUp() {
    const world = new MockGitWorld()
    const repository = world.repository(GITZOURITE)
    return {
      repository,
      picker: new MockCherryPicker(world, instantClock, () => NOW),
    }
  }

  it("copies the commits onto HEAD oldest first, whatever the order sent", async () => {
    const { repository, picker } = setUp()
    const before = repository.headSha
    const [newer, older] = cleanPicks(repository)
    if (newer === undefined || older === undefined) throw new Error("fixture")

    await picker.cherryPick(GITZOURITE, {
      commits: [commitSha(newer.sha), commitSha(older.sha)],
      recordOrigin: false,
    })

    const last = repository.commit(repository.headSha ?? "")
    const previous = repository.commit(last?.parents[0] ?? "")
    expect(previous).toMatchObject({
      parents: [before],
      subject: older.subject,
      author: older.author,
      files: older.files,
    })
    expect(last).toMatchObject({ subject: newer.subject, body: newer.body })
    expect(repository.localBranch("develop")?.tip).toBe(last?.sha)
  })

  it("records where each commit was picked from with -x", async () => {
    const { repository, picker } = setUp()
    const picked = first(cleanPicks(repository))

    await picker.cherryPick(GITZOURITE, {
      commits: [commitSha(picked.sha)],
      recordOrigin: true,
    })

    expect(repository.commit(repository.headSha ?? "")?.body).toContain(
      `(cherry picked from commit ${picked.sha})`
    )
  })

  it("stops on package.json, the commits after it pending", async () => {
    const { repository, picker } = setUp()
    const conflicting = first(
      commitsHeadLacks(repository).filter(stopsWhenPicked)
    )
    const later = cleanPicks(repository).find(
      ({ committer }) => committer.date > conflicting.committer.date
    )
    if (later === undefined) throw new Error("fixture")
    const before = repository.headSha

    expect(
      await picker.cherryPick(GITZOURITE, {
        commits: [commitSha(later.sha), commitSha(conflicting.sha)],
        recordOrigin: false,
      })
    ).toEqual({
      ok: true,
      value: {
        kind: "conflicted",
        conflicts: [{ path: "package.json", kind: "both-modified" }],
      },
    })
    expect(repository.operation).toEqual({
      kind: "cherry-pick",
      originalHead: before,
      current: conflicting.sha,
      remaining: [later.sha],
      recordOrigin: false,
    })
  })

  it("stops on package.json for a commit of origin/feat/export-pdf, which the graph shows", async () => {
    const { repository, picker } = setUp()
    const exported = first(
      commitsHeadLacks(repository).filter(({ subject }) =>
        subject.endsWith(" the export")
      )
    )
    const tip = repository.remoteBranch("origin", "feat/export-pdf")?.tip ?? ""
    expect(repository.isAncestor(exported.sha, tip)).toBe(true)

    expect(
      await picker.cherryPick(GITZOURITE, {
        commits: [commitSha(exported.sha)],
        recordOrigin: false,
      })
    ).toEqual({
      ok: true,
      value: {
        kind: "conflicted",
        conflicts: [{ path: "package.json", kind: "both-modified" }],
      },
    })
  })

  it("answers not-found for a commit the repository does not have", async () => {
    const { picker } = setUp()

    await expect(
      picker.cherryPick(GITZOURITE, {
        commits: [commitSha("f".repeat(40))],
        recordOrigin: false,
      })
    ).rejects.toMatchObject({ kind: "not-found" })
  })
})

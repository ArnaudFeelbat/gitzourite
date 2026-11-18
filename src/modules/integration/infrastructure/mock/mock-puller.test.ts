import { describe, expect, it } from "vitest"

import type { RepositoryPath } from "@/modules/repositories"
import { instantClock } from "@/shared/infrastructure/mock/mock-clock"
import { MockGitWorld } from "@/shared/infrastructure/mock/mock-git-world"
import { branch, fictionalRepository } from "@/test/branches"
import { openBranches } from "@/test/integration"

import { describePullerContract } from "../../application/ports/puller.contract"
import { MockPuller } from "./mock-puller"

const NOW = new Date("2026-03-02T10:00:00Z")
// Of gitzourite's seed: behind its remote branch, and diverged from it
// once what others pushed is fetched.
const BEHIND = "feat/cherry-pick"
const AHEAD = "fix/cherry-pick"

const GITZOURITE = fictionalRepository("gitzourite")

function pullInto(into: string) {
  return {
    remote: "origin",
    name: branch(into),
    into: branch(into),
    intoCheckedOut: false,
    mode: "fast-forward",
  } as const
}

describePullerContract(() => {
  const world = new MockGitWorld()
  // Each case in a repository of its own, HEAD on the open branch it needs.
  const checkOut = (path: RepositoryPath, which: "behind" | "ahead") => {
    const repository = world.repository(path)
    repository.setHead({
      kind: "branch",
      name: openBranches(repository)[which],
    })
    return path
  }
  const busy = world.repository(
    checkOut(fictionalRepository("chantier"), "behind")
  )
  busy.setOperation({
    kind: "merge",
    theirs: busy.localBranch("develop")?.tip ?? "",
    message: { subject: "Merge branch 'develop'", body: "" },
    files: [],
  })
  busy.workTree.setConflicts([{ path: "package.json", kind: "both-added" }])
  return {
    puller: new MockPuller(world, instantClock, () => NOW),
    behind: checkOut(GITZOURITE, "behind"),
    diverged: checkOut(fictionalRepository("prairie"), "ahead"),
    upToDate: fictionalRepository("jardin"),
    noUpstream: fictionalRepository("atelier"),
    busy: fictionalRepository("chantier"),
    dirty: checkOut(fictionalRepository("canopee"), "behind"),
    elsewhere: {
      repository: fictionalRepository("verger"),
      request: pullInto(
        openBranches(world.repository(fictionalRepository("verger"))).behind
      ),
    },
    offline: {
      repository: fictionalRepository("lanterne"),
      request: pullInto(BEHIND),
    },
  }
})

describe("MockPuller", () => {
  function setUp(path: string, head: string) {
    const world = new MockGitWorld()
    const repository = world.repository(path)
    repository.setHead({ kind: "branch", name: head })
    return {
      repository,
      puller: new MockPuller(world, instantClock, () => NOW),
    }
  }

  it("brings what others pushed into the remote-tracking branch", async () => {
    const { repository, puller } = setUp(GITZOURITE, AHEAD)
    const pushed = repository.remoteServerBranch("origin", AHEAD)?.tip

    await puller.pullCurrent(GITZOURITE, "merge")

    expect(repository.remoteBranch("origin", AHEAD)?.tip).toBe(pushed)
  })

  it("merges with a commit of the branch and its upstream", async () => {
    const { repository, puller } = setUp(GITZOURITE, AHEAD)
    const before = repository.headSha
    const pushed = repository.remoteServerBranch("origin", AHEAD)?.tip

    await puller.pullCurrent(GITZOURITE, "merge")

    expect(repository.commit(repository.headSha ?? "")).toMatchObject({
      parents: [before, pushed],
      subject: `Merge branch '${AHEAD}' of github.com:vous/origin`,
    })
  })

  it("replays the branch's own commit on top of its upstream", async () => {
    const { repository, puller } = setUp(GITZOURITE, AHEAD)
    const own = repository.commit(repository.headSha ?? "")
    const pushed = repository.remoteServerBranch("origin", AHEAD)?.tip

    await puller.pullCurrent(GITZOURITE, "rebase")

    const head = repository.commit(repository.headSha ?? "")
    expect(head).toMatchObject({
      parents: [pushed],
      subject: own?.subject,
      author: own?.author,
    })
    expect(head?.sha).not.toBe(own?.sha)
  })

  it("fast-forwards a branch not checked out, leaving HEAD", async () => {
    const { repository, puller } = setUp(GITZOURITE, "develop")
    const head = repository.headSha
    const remote = repository.remoteServerBranch("origin", BEHIND)?.tip

    expect(await puller.pullInto(GITZOURITE, pullInto(BEHIND))).toEqual({
      ok: true,
      value: { kind: "done", head: remote },
    })
    expect(repository.localBranch(BEHIND)?.tip).toBe(remote)
    expect(repository.headSha).toBe(head)
  })

  it("refuses to fast-forward a branch not checked out that diverged", async () => {
    const { puller } = setUp(GITZOURITE, "develop")

    expect(await puller.pullInto(GITZOURITE, pullInto(AHEAD))).toMatchObject({
      ok: false,
      error: { kind: "not-fast-forward" },
    })
  })

  it("only fast-forwards a branch not checked out", async () => {
    const { puller } = setUp(GITZOURITE, "develop")

    await expect(
      puller.pullInto(GITZOURITE, { ...pullInto(BEHIND), mode: "merge" })
    ).rejects.toMatchObject({ kind: "failed" })
  })

  it("pulls into the branch checked out as the current pull does", async () => {
    const { repository, puller } = setUp(GITZOURITE, BEHIND)
    const remote = repository.remoteServerBranch("origin", BEHIND)?.tip

    await puller.pullInto(GITZOURITE, {
      ...pullInto(BEHIND),
      intoCheckedOut: true,
      mode: "merge",
    })

    expect(repository.headSha).toBe(remote)
  })

  it("says a detached HEAD has nothing to pull", async () => {
    const world = new MockGitWorld()
    const puller = new MockPuller(world, instantClock)

    expect(
      await puller.pullCurrent(fictionalRepository("lanterne"), "merge")
    ).toMatchObject({ ok: false, error: { kind: "no-upstream" } })
  })
})

import { describe, expect, it } from "vitest"

import { instantClock } from "@/shared/infrastructure/mock/mock-clock"
import { MockGitWorld } from "@/shared/infrastructure/mock/mock-git-world"
import { branch, fictionalRepository } from "@/test/branches"

import { describeRemoteSyncContract } from "../../application/ports/remote-sync.contract"
import { MockBranchCatalog } from "./mock-branch-catalog"
import { mockSha } from "./mock-branches"
import { MockRemoteSync } from "./mock-remote-sync"

const GITZOURITE = fictionalRepository("gitzourite")
// Seeded behind what origin holds: someone pushed to it since.
const BEHIND_REMOTE = branch("fix/cherry-pick")

describeRemoteSyncContract(() => {
  const world = new MockGitWorld()
  const repository = world.repository(GITZOURITE)
  const main = repository.localBranch("main")
  const current = repository.remoteServerBranch("origin", BEHIND_REMOTE)
  const stale = repository.remoteBranch("origin", BEHIND_REMOTE)
  if (main === undefined || current === undefined || stale === undefined) {
    throw new Error("fixture")
  }
  repository.setLocalBranch({
    name: "feat/locale",
    tip: main.tip,
    upstream: null,
  })
  return {
    remotes: new MockRemoteSync(world, instantClock),
    repository: GITZOURITE,
    offline: fictionalRepository("lanterne"),
    fastForward: branch("develop"),
    unpublished: branch("feat/locale"),
    behindRemote: BEHIND_REMOTE,
    leases: { current: mockSha(current.tip), stale: mockSha(stale.tip) },
    local: {
      repository: fictionalRepository("atelier"),
      branch: branch("develop"),
    },
    protectedBranch: branch("main"),
  }
})

describe("MockRemoteSync", () => {
  function setUp() {
    const world = new MockGitWorld()
    return {
      remotes: new MockRemoteSync(world, instantClock),
      catalog: new MockBranchCatalog(world, instantClock),
    }
  }

  it("brings what others pushed with a fetch", async () => {
    const { remotes, catalog } = setUp()

    await remotes.fetch(GITZOURITE)

    const list = await catalog.list(GITZOURITE)
    expect(
      list.local.find(({ name }) => name === BEHIND_REMOTE)?.upstream?.state
    ).toEqual({ kind: "tracking", ahead: 1, behind: 1 })
  })

  it("leaves a pushed branch level with its upstream", async () => {
    const { remotes, catalog } = setUp()

    await remotes.push(GITZOURITE, branch("develop"))

    const list = await catalog.list(GITZOURITE)
    expect(
      list.local.find(({ name }) => name === "develop")?.upstream?.state
    ).toEqual({ kind: "tracking", ahead: 0, behind: 0 })
  })

  it("fails every push of the offline repository", async () => {
    const { remotes } = setUp()

    expect(
      await remotes.push(fictionalRepository("lanterne"), branch("develop"))
    ).toMatchObject({ ok: false, error: { kind: "network" } })
  })

  it("brings back with a fetch a tag deleted only here, as git follows tags", async () => {
    const world = new MockGitWorld()
    const remotes = new MockRemoteSync(world, instantClock)
    const repository = world.repository(GITZOURITE)
    repository.deleteTag("v0.1.0")

    await remotes.fetch(GITZOURITE)

    expect(repository.tag("v0.1.0")).toBeDefined()
  })

  it("deletes a remote branch for good: a fetch does not bring it back", async () => {
    const { remotes, catalog } = setUp()

    await remotes.deleteRemote(GITZOURITE, {
      remote: "origin",
      name: branch("feat/export-pdf"),
    })
    await remotes.fetch(GITZOURITE)

    const list = await catalog.list(GITZOURITE)
    expect(list.remote.map(({ name }) => name)).not.toContain("feat/export-pdf")
  })
})

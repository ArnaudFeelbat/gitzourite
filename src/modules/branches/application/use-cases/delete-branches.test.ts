import { describe, expect, it } from "vitest"

import { GatewayError } from "@/shared/application"
import { instantClock } from "@/shared/infrastructure/mock/mock-clock"
import { MockGitWorld } from "@/shared/infrastructure/mock/mock-git-world"
import { branch, fictionalRepository } from "@/test/branches"

import { MockBranchOperations } from "../../infrastructure/mock/mock-branch-operations"
import { MockRemoteSync } from "../../infrastructure/mock/mock-remote-sync"
import type { RemoteSync } from "../ports/remote-sync"
import { deleteBranches } from "./delete-branches"

const GITZOURITE = fictionalRepository("gitzourite")
const LANTERNE = fictionalRepository("lanterne")
const EXPORT = { remote: "origin", name: branch("feat/export-pdf") }

/** Ports on one world, where `feat/export` tracks origin/feat/export-pdf. */
function setUp(remotes?: (world: MockGitWorld) => RemoteSync) {
  const world = new MockGitWorld()
  for (const path of [GITZOURITE, LANTERNE]) {
    const repository = world.repository(path)
    const tip = repository.remoteBranch(EXPORT.remote, EXPORT.name)?.tip
    if (tip !== undefined) {
      repository.setLocalBranch({
        name: "feat/export",
        tip,
        upstream: { remote: EXPORT.remote, name: EXPORT.name },
      })
    }
  }
  return {
    world,
    ports: {
      operations: new MockBranchOperations(world, instantClock),
      remotes: remotes?.(world) ?? new MockRemoteSync(world, instantClock),
    },
  }
}

describe("deleteBranches", () => {
  it("deletes the local branch alone when no remote one is asked for", async () => {
    const { world, ports } = setUp()

    expect(
      await deleteBranches(ports, GITZOURITE, {
        name: branch("feat/export"),
        force: false,
        remote: null,
      })
    ).toEqual({ ok: true, value: { local: "feat/export", remote: null } })
    expect(
      world.repository(GITZOURITE).remoteServerBranch("origin", EXPORT.name)
    ).toBeDefined()
  })

  it("deletes the local branch, then the remote one", async () => {
    const { world, ports } = setUp()

    expect(
      await deleteBranches(ports, GITZOURITE, {
        name: branch("feat/export"),
        force: false,
        remote: EXPORT,
      })
    ).toEqual({ ok: true, value: { local: "feat/export", remote: EXPORT } })
    const repository = world.repository(GITZOURITE)
    expect(repository.localBranch("feat/export")).toBeUndefined()
    expect(repository.remoteServerBranch("origin", EXPORT.name)).toBeUndefined()
  })

  it("leaves both in place when the local branch is refused", async () => {
    const { world, ports } = setUp()

    expect(
      await deleteBranches(ports, GITZOURITE, {
        name: branch("fix/cherry-pick"),
        force: false,
        remote: { remote: "origin", name: branch("fix/cherry-pick") },
      })
    ).toMatchObject({
      ok: false,
      error: { kind: "local", error: { kind: "not-fully-merged" } },
    })
    expect(
      world
        .repository(GITZOURITE)
        .remoteServerBranch("origin", "fix/cherry-pick")
    ).toBeDefined()
  })

  it("says the local branch went and the remote one did not", async () => {
    const { world, ports } = setUp()

    expect(
      await deleteBranches(ports, LANTERNE, {
        name: branch("feat/export"),
        force: false,
        remote: EXPORT,
      })
    ).toMatchObject({
      ok: false,
      error: {
        kind: "remote",
        local: "feat/export",
        remote: EXPORT,
        error: { kind: "network" },
      },
    })
    expect(world.repository(LANTERNE).localBranch("feat/export")).toBe(
      undefined
    )
  })

  it("answers a remote deletion no one expected as a value, the local branch gone", async () => {
    const failure = new GatewayError("unavailable")
    const { ports } = setUp((world) => {
      const remotes = new MockRemoteSync(world, instantClock)
      return {
        fetch: (path) => remotes.fetch(path),
        push: (path, name) => remotes.push(path, name),
        forcePush: (path, request) => remotes.forcePush(path, request),
        deleteRemote: () => Promise.reject(failure),
      }
    })

    expect(
      await deleteBranches(ports, GITZOURITE, {
        name: branch("feat/export"),
        force: false,
        remote: EXPORT,
      })
    ).toEqual({
      ok: false,
      error: {
        kind: "remote",
        local: "feat/export",
        remote: EXPORT,
        error: { kind: "unexpected", error: failure },
      },
    })
  })
})

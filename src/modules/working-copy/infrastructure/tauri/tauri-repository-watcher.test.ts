import { emit } from "@tauri-apps/api/event"
import { clearMocks, mockIPC } from "@tauri-apps/api/mocks"
import { afterEach, describe, expect, it, vi } from "vitest"

import { fictionalRepository } from "@/test/branches"
import { commandArgument, tauriRejection } from "@/test/tauri-ipc"

import { describeRepositoryWatcherContract } from "../../application/ports/repository-watcher.contract"
import { TauriRepositoryWatcher } from "./tauri-repository-watcher"

const CANOPEE = fictionalRepository("canopee")
const GITZOURITE = fictionalRepository("gitzourite")

/** Stands for src-tauri: the commands answer, events go through mocks. */
function fakeRust(calls: unknown[] = []): void {
  mockIPC(
    (command, args) => {
      calls.push({ command, path: commandArgument(args, "path") })
      return null
    },
    { shouldMockEvents: true }
  )
}

afterEach(() => {
  clearMocks()
})

describeRepositoryWatcherContract(() => {
  fakeRust()
  return {
    watcher: new TauriRepositoryWatcher(),
    repository: CANOPEE,
    other: GITZOURITE,
    changeOutside: (repository) =>
      emit("repository-changed", { path: repository }),
  }
})

describe("TauriRepositoryWatcher", () => {
  it("watches a repository once in Rust, and stops it with the last watch", async () => {
    const calls: unknown[] = []
    fakeRust(calls)
    const watcher = new TauriRepositoryWatcher()

    const first = await watcher.watch(CANOPEE, vi.fn())
    const second = await watcher.watch(CANOPEE, vi.fn())
    await first()
    const afterFirst = [...calls]
    await second()

    expect(afterFirst).toEqual([{ command: "watch_repository", path: CANOPEE }])
    expect(calls.at(-1)).toEqual({
      command: "unwatch_repository",
      path: CANOPEE,
    })
  })

  it("keeps Rust watching when a watch ends while another starts", async () => {
    const calls: unknown[] = []
    fakeRust(calls)
    const watcher = new TauriRepositoryWatcher()

    // A screen mounted twice: the first watch is stopped as it starts.
    const first = watcher.watch(CANOPEE, vi.fn())
    const second = watcher.watch(CANOPEE, vi.fn())
    await (
      await first
    )()
    await second

    expect(calls).toEqual([{ command: "watch_repository", path: CANOPEE }])
  })

  it("watches again after a failed call, rather than failing for good", async () => {
    let refuse = true
    mockIPC(
      () => {
        if (refuse) {
          refuse = false
          return tauriRejection({
            kind: "failed",
            message: "cannot watch",
            details: null,
          })
        }
        return null
      },
      { shouldMockEvents: true }
    )
    const watcher = new TauriRepositoryWatcher()

    await expect(watcher.watch(CANOPEE, vi.fn())).rejects.toMatchObject({
      kind: "failed",
    })
    await expect(watcher.watch(CANOPEE, vi.fn())).resolves.toBeTypeOf(
      "function"
    )
  })

  it("reads a payload naming no repository as a change of every one", async () => {
    fakeRust()
    const watcher = new TauriRepositoryWatcher()
    const onChange = vi.fn()
    await watcher.watch(CANOPEE, onChange)

    await emit("repository-changed", { where: 3 })

    await vi.waitFor(() => {
      expect(onChange).toHaveBeenCalledOnce()
    })
  })

  it("rejects with a GatewayError when Rust cannot watch", async () => {
    mockIPC(
      () =>
        tauriRejection({
          kind: "not-a-repository",
          message: "cannot watch",
          details: null,
        }),
      { shouldMockEvents: true }
    )

    await expect(
      new TauriRepositoryWatcher().watch(CANOPEE, vi.fn())
    ).rejects.toMatchObject({ name: "GatewayError", kind: "not-found" })
  })
})

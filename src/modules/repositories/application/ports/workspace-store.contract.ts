import { describe, expect, it } from "vitest"

import { parseRepositoryPath, type RepositoryPath } from "../../domain/path"
import {
  EMPTY_WORKSPACE,
  type RepositoryWorkspace,
} from "../../domain/workspace"

import type { WorkspaceStore } from "./workspace-store"

function pathOf(name: string): RepositoryPath {
  const path = parseRepositoryPath(`/Users/vous/Projets/${name}`)
  if (path === null) throw new Error("fixture")
  return path
}

const TWO_TABS: RepositoryWorkspace = {
  tabs: [
    { path: pathOf("canopee"), name: "canopee" },
    { path: pathOf("lanterne"), name: "lanterne" },
  ],
  activePath: pathOf("lanterne"),
  recents: [
    { path: pathOf("lanterne"), name: "lanterne" },
    { path: pathOf("canopee"), name: "canopee" },
    { path: pathOf("archive"), name: "archive" },
  ],
}

/** What every WorkspaceStore must do. Each fixture starts with nothing kept. */
export function describeWorkspaceStoreContract(
  createStore: () => WorkspaceStore
): void {
  describe("WorkspaceStore contract", () => {
    it("loads the empty workspace when nothing was kept", async () => {
      expect(await createStore().load()).toEqual(EMPTY_WORKSPACE)
    })

    it("loads what it kept", async () => {
      const store = createStore()

      await store.save(TWO_TABS)

      expect(await store.load()).toEqual(TWO_TABS)
    })

    it("keeps the last workspace saved", async () => {
      const store = createStore()

      await store.save(TWO_TABS)
      await store.save(EMPTY_WORKSPACE)

      expect(await store.load()).toEqual(EMPTY_WORKSPACE)
    })
  })
}

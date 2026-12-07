import { createContext, useContext } from "react"

import type { RepositoryPath } from "@/modules/repositories"

import type { Stash } from "../../domain/stash"

/** A stash acted on, on the repository shown when it was. */
export interface StashRequest {
  readonly repository: RepositoryPath
  readonly stash: Stash
}

/** What a stash operation is, while it runs. */
export type StashOperationKind = "push" | "apply" | "pop" | "drop"

/** What the toolbar, the sidebar, the graph and the palette share. */
export interface StashActions {
  /** Stashes every change of the working copy, untracked files included. */
  readonly push: (repository: RepositoryPath) => void
  readonly apply: (request: StashRequest) => void
  readonly pop: (request: StashRequest) => void
  /** Opens the confirmation of a drop. */
  readonly askDrop: (request: StashRequest) => void
  /**
   * The operation running, if any: another cannot be sent until it ends,
   * as git would refuse two at once.
   */
  readonly running: StashOperationKind | null
}

/** Provided by components/stashes-provider.tsx. */
export const StashActionsContext = createContext<StashActions | null>(null)

export function useStashActions(): StashActions {
  const actions = useContext(StashActionsContext)
  if (actions === null) {
    throw new Error("useStashActions must be used inside <StashesProvider>")
  }
  return actions
}

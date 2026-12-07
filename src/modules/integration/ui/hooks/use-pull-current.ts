import { headBranch, useBranchList, type BranchName } from "@/modules/branches"
import { useActiveRepository } from "@/modules/repositories"

import { useOperationStatus } from "./use-integration"

/** The branch checked out, and the remote branch a pull brings into it. */
export interface PullTarget {
  readonly into: BranchName
  readonly remote: string
  readonly name: BranchName
}

/** What the toolbar's Pull would pull, or that it cannot now. */
export type PullCurrent =
  | { readonly kind: "ready"; readonly target: PullTarget }
  | { readonly kind: "blocked" }

const BLOCKED: PullCurrent = { kind: "blocked" }

/**
 * Whether the branch checked out can be pulled: there must be one, with an
 * upstream still there, and no operation stopped in progress.
 */
export function usePullCurrent(): PullCurrent {
  const repository = useActiveRepository()
  const path = repository?.path ?? null
  const status = useOperationStatus(path).data
  const list = useBranchList(path)
  if (
    repository === null ||
    status?.kind === "in-progress" ||
    repository.head.kind !== "branch" ||
    list.data === undefined
  ) {
    return BLOCKED
  }
  const current = headBranch(list.data)
  const upstream = current?.upstream ?? null
  if (current === null || upstream === null || upstream.state.kind === "gone") {
    return BLOCKED
  }
  return {
    kind: "ready",
    target: {
      into: current.name,
      remote: upstream.remote,
      name: upstream.name,
    },
  }
}

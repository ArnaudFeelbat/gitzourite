import { useTranslation } from "react-i18next"

import { headBranch, useBranchList, type BranchName } from "@/modules/branches"
import { useActiveRepository } from "@/modules/repositories"

import { operationInProgressText } from "../components/operation-text"
import { useOperationStatus } from "./use-integration"

/** The branch checked out, and the remote branch a pull brings into it. */
export interface PullTarget {
  readonly into: BranchName
  readonly remote: string
  readonly name: BranchName
}

/** What the toolbar's Pull would pull, or why it cannot now. */
export type PullCurrent =
  | { readonly kind: "ready"; readonly target: PullTarget }
  | { readonly kind: "blocked"; readonly reason: string }

/**
 * Whether the branch checked out can be pulled: there must be one, with an
 * upstream still there, and no operation stopped in progress.
 */
export function usePullCurrent(): PullCurrent {
  const { t } = useTranslation(["integration", "common"])
  const repository = useActiveRepository()
  const path = repository?.path ?? null
  const status = useOperationStatus(path).data
  const list = useBranchList(path)
  if (repository === null) {
    return {
      kind: "blocked",
      reason: t("toolbar.needsRepository", { ns: "common" }),
    }
  }
  if (status?.kind === "in-progress") {
    return {
      kind: "blocked",
      reason: operationInProgressText(status.operation, t),
    }
  }
  switch (repository.head.kind) {
    case "unborn":
      return { kind: "blocked", reason: t("blocked.unborn") }
    case "detached":
      return { kind: "blocked", reason: t("pull.detached") }
    case "branch":
      break
  }
  if (list.isError) {
    return { kind: "blocked", reason: t("merge.branchesFailed") }
  }
  if (list.data === undefined) {
    return { kind: "blocked", reason: t("pull.reading") }
  }
  const current = headBranch(list.data)
  if (current === null) {
    return { kind: "blocked", reason: t("pull.detached") }
  }
  const { upstream } = current
  if (upstream === null) {
    return {
      kind: "blocked",
      reason: t("pull.noUpstream", { branch: current.name }),
    }
  }
  if (upstream.state.kind === "gone") {
    return {
      kind: "blocked",
      reason: t("pull.upstreamGone", { branch: current.name }),
    }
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

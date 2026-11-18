import type { BranchName } from "@/modules/branches"
import { assertNever } from "@/shared/domain"

import type { OperationStatus } from "./operation"

/** The branch merged into the one checked out. */
export type MergeSource =
  | { readonly kind: "local"; readonly name: BranchName }
  | {
      readonly kind: "remote"
      readonly remote: string
      readonly name: BranchName
    }

/** The source as git names it short: `feat/x`, `origin/feat/x`. */
export function mergeSourceLabel(source: MergeSource): string {
  switch (source.kind) {
    case "local":
      return source.name
    case "remote":
      return `${source.remote}/${source.name}`
    default:
      return assertNever(source)
  }
}

/** The message of a squash merge's one commit. */
export interface SquashMessage {
  /** One line, not blank. */
  readonly summary: string
  readonly description: string | null
}

/** How the source's commits are brought in. */
export type MergeMode =
  /** Always a merge commit with both parents (`--no-ff`). */
  | { readonly kind: "merge-commit" }
  /** One commit with all the source's changes, on HEAD alone. */
  | { readonly kind: "squash"; readonly message: SquashMessage }
  /** HEAD's branch moved to the source; only when it has no own commit. */
  | { readonly kind: "fast-forward" }

export type MergeModeKind = MergeMode["kind"]

/** What merging the source would bring in. */
export interface MergePreview {
  /** The source's commits HEAD lacks. */
  readonly commits: number
  /** HEAD is an ancestor of the source, which has commits to bring. */
  readonly fastForward: boolean
}

/**
 * Why a mode cannot be chosen: the source has nothing HEAD lacks, or HEAD
 * has commits of its own, so it cannot just move forward.
 */
export type MergeModeUnavailable = "up-to-date" | "diverged"

/** Per mode, why it is unavailable, or null when it can be chosen. */
export type MergeModeAvailability = {
  readonly [Kind in MergeModeKind]: MergeModeUnavailable | null
}

export function mergeModeAvailability(
  preview: MergePreview
): MergeModeAvailability {
  const upToDate = preview.commits === 0 ? "up-to-date" : null
  return {
    "merge-commit": upToDate,
    squash: upToDate,
    "fast-forward": preview.fastForward ? null : (upToDate ?? "diverged"),
  }
}

/**
 * The squash commit's message, pre-filled: `Squash branch 'feat/x' into
 * develop`, without the target when HEAD is on no branch.
 */
export function defaultSquashMessage(
  source: MergeSource,
  into: BranchName | null
): SquashMessage {
  const squashed = `Squash branch '${mergeSourceLabel(source)}'`
  return {
    summary: into === null ? squashed : `${squashed} into ${into}`,
    description: null,
  }
}

/** Why the source cannot be merged now. */
export type MergeBlocker = "operation-in-progress" | "same-branch"

/** What stops `source` from being merged into `head` now, or null. */
export function mergeBlocker({
  head,
  source,
  operation,
}: {
  /** HEAD's branch; null when HEAD is detached. */
  readonly head: BranchName | null
  readonly source: MergeSource
  readonly operation: OperationStatus
}): MergeBlocker | null {
  if (operation.kind === "in-progress") {
    return "operation-in-progress"
  }
  return source.kind === "local" && source.name === head ? "same-branch" : null
}

import { z } from "zod"

/** `ConflictKind` in src-tauri/src/git/status.rs. */
const CONFLICT_KINDS = [
  "both-deleted",
  "added-by-us",
  "deleted-by-them",
  "added-by-them",
  "deleted-by-us",
  "both-added",
  "both-modified",
] as const

const conflictDto = z.object({
  path: z.string(),
  kind: z.enum(CONFLICT_KINDS),
})

/** `Outcome` in src-tauri/src/git/integration.rs. */
export const outcomeDto = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("done"), head: z.string() }),
  z.object({ kind: z.literal("up-to-date") }),
  z.object({ kind: z.literal("conflicted"), conflicts: z.array(conflictDto) }),
])

export type OutcomeDto = z.infer<typeof outcomeDto>

/** `MergePreview` in src-tauri/src/git/merging.rs. */
export const mergePreviewDto = z.object({
  commits: z.number().int().nonnegative(),
  fastForward: z.boolean(),
})

/** `OperationStatus` in src-tauri/src/git/operation.rs. */
export const operationStatusDto = z.object({
  operation: z.enum([
    "none",
    "merge",
    "squash-merge",
    "cherry-pick",
    "rebase",
    "revert",
  ]),
  conflicts: z.array(conflictDto),
})

export type OperationStatusDto = z.infer<typeof operationStatusDto>

/** `RewriteTarget` in src-tauri/src/git/rewriting.rs. */
export const rewriteTargetDto = z.object({
  message: z.string(),
  pushed: z.boolean(),
})

/** The branch's new tip a rewrite answers. */
export const rewrittenDto = z.string()

/** What a command that answers nothing serializes `()` to. */
export const nothingDto = z.null()

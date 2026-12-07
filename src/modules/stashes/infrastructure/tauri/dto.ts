import { z } from "zod"

/** `Stash` in src-tauri/src/git/stash.rs; `date` in Unix seconds. */
const stashDto = z.object({
  index: z.number().int().nonnegative(),
  sha: z.string(),
  base: z.string(),
  message: z.string(),
  date: z.number().int(),
})

/** What `list_stashes` answers. */
export const stashListDto = z.array(stashDto)

export type StashListDto = z.infer<typeof stashListDto>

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

/** `Applied` in src-tauri/src/git/stash.rs: what an apply or a pop answers. */
export const appliedDto = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("applied") }),
  z.object({
    kind: z.literal("conflicted"),
    conflicts: z.array(
      z.object({ path: z.string(), kind: z.enum(CONFLICT_KINDS) })
    ),
  }),
])

export type AppliedDto = z.infer<typeof appliedDto>

/** What a command that answers nothing serializes `()` to. */
export const nothingDto = z.null()

import { z } from "zod"

const CHANGE_STATUSES = [
  "added",
  "modified",
  "deleted",
  "renamed",
  "copied",
  "type-changed",
  "untracked",
] as const

const CONFLICT_KINDS = [
  "both-deleted",
  "added-by-us",
  "deleted-by-them",
  "added-by-them",
  "deleted-by-us",
  "both-added",
  "both-modified",
] as const

const fileChangeDto = z.object({
  status: z.enum(CHANGE_STATUSES),
  path: z.string(),
  oldPath: z.string().nullable(),
})

/** `WorkingCopyStatus` in src-tauri/src/git/status.rs. */
export const workingCopyStatusDto = z.object({
  staged: z.array(fileChangeDto),
  unstaged: z.array(fileChangeDto),
  conflicted: z.array(
    z.object({ path: z.string(), kind: z.enum(CONFLICT_KINDS) })
  ),
})

/** `Committed` in src-tauri/src/git/committing.rs. */
export const committedDto = z.object({ sha: z.string() })

export type CommittedDto = z.infer<typeof committedDto>

/** `Option<LastCommit>` in src-tauri/src/git/committing.rs. */
export const lastCommitDto = z
  .object({ sha: z.string(), message: z.string(), pushed: z.boolean() })
  .nullable()

export type LastCommitDto = z.infer<typeof lastCommitDto>

/** What a command that answers nothing serializes `()` to. */
export const nothingDto = z.null()

/** The payload of the `repository-changed` event, from src-tauri/src/commands.rs. */
export const repositoryChangedDto = z.object({ path: z.string() })

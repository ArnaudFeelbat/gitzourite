import { z } from "zod"

/** `Repository` in src-tauri/src/git/repository.rs. */
export const repositoryDto = z.object({
  path: z.string(),
  name: z.string(),
  head: z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("branch"), name: z.string() }),
    z.object({ kind: z.literal("detached"), sha: z.string() }),
    z.object({ kind: z.literal("unborn"), branch: z.string() }),
  ]),
})

export type RepositoryDto = z.infer<typeof repositoryDto>

/** `Worktree` in src-tauri/src/git/worktree.rs. */
export const worktreeDto = z.object({
  path: z.string(),
  branch: z.string().nullable(),
})

export type WorktreeDto = z.infer<typeof worktreeDto>

/** What a command that answers nothing serializes `()` to. */
export const nothingDto = z.null()

/** What the folder picker answers: a path, or null when cancelled. */
export const folderChoiceDto = z.string().nullable()

const knownRepositoryDto = z.object({ path: z.string(), name: z.string() })

/**
 * The workspace as the store file keeps it. Versioned, so a later shape can
 * tell an old file from a corrupt one.
 */
export const workspaceDto = z.object({
  version: z.literal(1),
  tabs: z.array(knownRepositoryDto),
  activePath: z.string().nullable(),
  recents: z.array(knownRepositoryDto),
})

export type WorkspaceDto = z.infer<typeof workspaceDto>

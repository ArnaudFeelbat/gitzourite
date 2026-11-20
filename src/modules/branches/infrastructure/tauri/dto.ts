import { z } from "zod"

const upstreamDto = z.object({
  remote: z.string(),
  name: z.string(),
  gone: z.boolean(),
  ahead: z.number().int().nonnegative(),
  behind: z.number().int().nonnegative(),
})

/** `BranchList` in src-tauri/src/git/branches.rs. */
export const branchListDto = z.object({
  local: z.array(
    z.object({
      name: z.string(),
      tip: z.string(),
      head: z.boolean(),
      upstream: upstreamDto.nullable(),
    })
  ),
  remote: z.array(
    z.object({ remote: z.string(), name: z.string(), tip: z.string() })
  ),
})

export type BranchListDto = z.infer<typeof branchListDto>

/** `CheckedOut` in src-tauri/src/git/branches.rs. */
const countDto = z.number().int().nonnegative()

export const checkedOutDto = z.object({
  branch: z.string(),
  created: z.boolean(),
  update: z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("unchanged") }),
    z.object({
      kind: z.literal("fast-forwarded"),
      from: z.string(),
      to: z.string(),
      commits: countDto,
    }),
    z.object({
      kind: z.literal("diverged"),
      ahead: countDto,
      behind: countDto,
    }),
    z.object({ kind: z.literal("fast-forward-refused"), details: z.string() }),
  ]),
})

export type CheckedOutDto = z.infer<typeof checkedOutDto>

/** A commit's full id, as `checkout_commit` and `reset_branch` answer it. */
export const commitIdDto = z.string()

/** What a command that answers nothing serializes `()` to. */
export const nothingDto = z.null()

/** `Pushed` in src-tauri/src/git/remote.rs. */
export const pushedDto = z.object({
  remote: z.string(),
  branch: z.string(),
  upstreamSet: z.boolean(),
})

export type PushedDto = z.infer<typeof pushedDto>

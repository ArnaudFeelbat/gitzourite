import { z } from "zod"

/** `origin_url` in src-tauri/src/commands.rs: null when there is no origin. */
export const originUrlDto = z.string().nullable()

/** `GitHubToken` in src-tauri/src/github/token.rs, or null for none. */
export const gitHubTokenDto = z
  .object({
    token: z.string(),
    source: z.enum(["gh", "keychain"]),
  })
  .nullable()

export type GitHubTokenDto = z.infer<typeof gitHubTokenDto>

/** What a command that answers nothing serializes `()` to. */
export const nothingDto = z.null()

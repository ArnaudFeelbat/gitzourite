import { invoke, type InvokeArgs } from "@tauri-apps/api/core"
import { z } from "zod"

import { GatewayError, type GatewayErrorKind } from "@/shared/application"
import { assertNever, fail, succeed, type Result } from "@/shared/domain"

/**
 * The kinds src-tauri/src/git/error.rs, src-tauri/src/github/error.rs and
 * src-tauri/src/web_page.rs serialize, one for one (`failed` is in all).
 */
const COMMAND_FAILURE_KINDS = [
  "not-a-repository",
  "git-missing",
  "auth-failed",
  "destination-exists",
  "invalid-url",
  "network",
  "not-found",
  "rejected",
  "would-overwrite",
  "branch-exists",
  "invalid-branch-name",
  "invalid-tag-name",
  "not-on-remote",
  "not-fully-merged",
  "current-branch",
  "checked-out-elsewhere",
  "no-remote",
  "protected-branch",
  "nothing-to-commit",
  "nothing-to-amend",
  "nothing-to-stash",
  "hook-failed",
  "identity-unknown",
  "unmerged-files",
  "not-fast-forward",
  "operation-in-progress",
  "no-upstream",
  "no-operation",
  "head-moved",
  "detached-head",
  "not-on-branch",
  "merge-in-range",
  "dirty-working-tree",
  "root-commit",
  "worktree-dirty",
  "invalid-token",
  "keychain-failed",
  "refused-url",
  "failed",
] as const

export type CommandFailureKind = (typeof COMMAND_FAILURE_KINDS)[number]

/**
 * The operations src-tauri/src/git/operation.rs names as stopped in
 * progress, when an `operation-in-progress` failure says which.
 */
const STOPPED_OPERATIONS = [
  "merge",
  "squash-merge",
  "cherry-pick",
  "rebase",
  "revert",
] as const

const commandFailureSchema = z.object({
  kind: z.enum(COMMAND_FAILURE_KINDS),
  message: z.string(),
  details: z.string().nullable(),
  /** Left out by every failure but an operation in progress it can name. */
  operation: z.enum(STOPPED_OPERATIONS).optional(),
  /** Left out by every failure but a branch checked out in a work tree it can name. */
  worktree: z.string().optional(),
})

/**
 * How a Rust command said it failed. The module's adapter decides which
 * kinds are expected outcomes of its operation (a domain `Result`) and turns
 * the rest into a GatewayError with `gatewayErrorOf`.
 */
export type CommandFailure = z.infer<typeof commandFailureSchema>

/**
 * Calls a Rust command and parses its answer with `schema`. A failure the
 * command reported comes back as a value; everything else throws a
 * GatewayError: an answer that does not parse is `invalid-response`, and a
 * rejection that is not a command's failure (Tauri's own errors are plain
 * strings: unknown command, refused permission) is `unavailable`.
 */
export async function invokeCommand<Schema extends z.ZodType>(
  command: string,
  args: InvokeArgs,
  schema: Schema
): Promise<Result<z.output<Schema>, CommandFailure>> {
  let answer: unknown
  try {
    answer = await invoke<unknown>(command, args)
  } catch (rejection: unknown) {
    return fail(parseRejection(rejection))
  }
  const parsed = schema.safeParse(answer)
  if (!parsed.success) {
    throw new GatewayError("invalid-response", { cause: parsed.error })
  }
  return succeed(parsed.data)
}

function parseRejection(rejection: unknown): CommandFailure {
  if (typeof rejection === "string" || rejection instanceof Error) {
    throw new GatewayError("unavailable", { cause: rejection })
  }
  const parsed = commandFailureSchema.safeParse(rejection)
  if (!parsed.success) {
    throw new GatewayError("invalid-response", { cause: parsed.error })
  }
  return parsed.data
}

/** A command's failure, as the GatewayError the UI maps to a message. */
export function gatewayErrorOf(failure: CommandFailure): GatewayError {
  return new GatewayError(gatewayKindOf(failure.kind), {
    cause: new Error(failure.message),
    details: failure.details,
  })
}

function gatewayKindOf(kind: CommandFailureKind): GatewayErrorKind {
  switch (kind) {
    case "not-a-repository":
    case "invalid-url":
    case "not-found":
      return "not-found"
    case "git-missing":
      return "git-missing"
    case "auth-failed":
      return "unauthorized"
    case "destination-exists":
      return "conflict"
    case "network":
      return "unavailable"
    case "rejected":
    case "protected-branch":
      return "rejected"
    case "would-overwrite":
    case "branch-exists":
    case "not-fully-merged":
    case "current-branch":
    case "checked-out-elsewhere":
    case "nothing-to-commit":
    case "nothing-to-amend":
    case "nothing-to-stash":
    case "unmerged-files":
    case "not-fast-forward":
    case "operation-in-progress":
    case "no-operation":
    case "head-moved":
    case "detached-head":
    case "not-on-branch":
    case "merge-in-range":
    case "dirty-working-tree":
    case "root-commit":
    case "worktree-dirty":
      return "conflict"
    // refused-url: a link that is not https, which Rust will not open.
    case "hook-failed":
    case "invalid-token":
    case "refused-url":
      return "rejected"
    case "no-remote":
    case "no-upstream":
    case "not-on-remote":
      return "not-found"
    // keychain-failed: a locked Keychain, or access denied; its own words
    // say which.
    case "invalid-branch-name":
    case "invalid-tag-name":
    case "identity-unknown":
    case "keychain-failed":
    case "failed":
      return "failed"
    default:
      return assertNever(kind)
  }
}

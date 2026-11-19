import { GatewayError } from "@/shared/application"
import { fail, succeed, type Result } from "@/shared/domain"
import {
  gatewayErrorOf,
  invokeCommand,
} from "@/shared/infrastructure/tauri-invoke"

import type { GitHubAccount } from "../../application/ports/github-account"
import type { GitHubTokenSource } from "../../application/ports/github-token-source"
import type {
  GitHubSignIn,
  GitHubToken,
  TokenRefusal,
} from "../../domain/credentials"
import { gitHubTokenDto, nothingDto } from "./dto"
import { foundTokenFromDto, MalformedAnswer, type FoundToken } from "./mapper"

/**
 * The GitHub token, through src-tauri/src/commands.rs: `gh auth token`,
 * else the Keychain. Read anew on each call, never kept: `gh` may log in or
 * out, and a token be pasted or forgotten, while the app runs.
 */
export class TauriGitHubCredentials
  implements GitHubAccount, GitHubTokenSource
{
  async token(): Promise<GitHubToken | null> {
    return (await lookUp())?.token ?? null
  }

  async signIn(): Promise<GitHubSignIn> {
    const found = await lookUp()
    return found === null
      ? { kind: "signed-out" }
      : { kind: "signed-in", source: found.source }
  }

  async save(token: string): Promise<Result<null, TokenRefusal>> {
    const outcome = await invokeCommand(
      "save_github_token",
      { token },
      nothingDto
    )
    if (outcome.ok) {
      return succeed(null)
    }
    const { kind, details } = outcome.error
    if (kind === "invalid-token") {
      return fail({ kind, details })
    }
    throw gatewayErrorOf(outcome.error)
  }

  async forget(): Promise<void> {
    const outcome = await invokeCommand("forget_github_token", {}, nothingDto)
    if (!outcome.ok) {
      throw gatewayErrorOf(outcome.error)
    }
  }
}

async function lookUp(): Promise<FoundToken | null> {
  const outcome = await invokeCommand("github_token", {}, gitHubTokenDto)
  if (!outcome.ok) {
    throw gatewayErrorOf(outcome.error)
  }
  try {
    return foundTokenFromDto(outcome.value)
  } catch (cause: unknown) {
    if (cause instanceof MalformedAnswer) {
      throw new GatewayError("invalid-response", { cause })
    }
    throw cause
  }
}

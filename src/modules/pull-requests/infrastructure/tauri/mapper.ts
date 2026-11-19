import {
  parseGitHubToken,
  type GitHubToken,
  type TokenSource,
} from "../../domain/credentials"
import type { GitHubTokenDto } from "./dto"

/** Rust described something the domain cannot hold. */
export class MalformedAnswer extends Error {
  override readonly name = "MalformedAnswer"
}

/** A token Rust found, and where; null for none. */
export interface FoundToken {
  readonly token: GitHubToken
  readonly source: TokenSource
}

/**
 * Throws MalformedAnswer for a token no GitHub token looks like. The
 * message never quotes it.
 */
export function foundTokenFromDto(dto: GitHubTokenDto): FoundToken | null {
  if (dto === null) {
    return null
  }
  const token = parseGitHubToken(dto.token)
  if (token === null) {
    throw new MalformedAnswer("The GitHub token is blank or holds spaces")
  }
  return { token, source: dto.source }
}

import type { GitHubToken } from "../../domain/credentials"

/**
 * The token GitHub calls are made with: `gh`'s login, else the one pasted,
 * else null. Only the adapters that call GitHub read it, so the token never
 * reaches a screen or a cache. Rejects with a GatewayError.
 */
export interface GitHubTokenSource {
  token(): Promise<GitHubToken | null>
}

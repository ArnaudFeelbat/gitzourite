import type { Result } from "@/shared/domain"

import type { GitHubSignIn, TokenRefusal } from "../../domain/credentials"

/**
 * Whether the app can call GitHub, and the token the user pastes when `gh`
 * is not logged in. It never hands out the token itself. Rejects with a
 * GatewayError (a locked Keychain).
 */
export interface GitHubAccount {
  signIn(): Promise<GitHubSignIn>
  /** Keeps a pasted token in the Keychain, replacing any kept before. */
  save(token: string): Promise<Result<null, TokenRefusal>>
  /** Forgets the pasted token; a `gh` login stays, as it is `gh`'s. */
  forget(): Promise<void>
}

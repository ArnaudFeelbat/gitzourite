import type { Brand } from "@/shared/domain"

/**
 * A token the GitHub API accepts as `Authorization: Bearer`. A secret: it is
 * sent to api.github.com and nowhere else, never logged, never stored by the
 * front end.
 */
export type GitHubToken = Brand<string, "GitHubToken">

// Spaces of any script, and control characters: no GitHub token holds one.
const SPACE_OR_CONTROL = /[\s\p{Cc}]/u

/**
 * A token as pasted, trimmed of the blank lines and spaces copying brings
 * along; null when it is empty or holds spaces or control characters, as
 * no GitHub token does (src-tauri/src/github/token.rs checks the same).
 */
export function parseGitHubToken(text: string): GitHubToken | null {
  const token = text.trim()
  if (token === "" || SPACE_OR_CONTROL.test(token)) {
    return null
  }
  // The brand is what this parser exists to give.
  return token as GitHubToken
}

/**
 * Where the token comes from: the `gh` CLI's login, or one the user pasted
 * into the Keychain. Only a pasted one can be forgotten from the app.
 */
export type TokenSource = "gh" | "keychain"

/** Whether the app can call GitHub, without the token itself. */
export type GitHubSignIn =
  | { readonly kind: "signed-out" }
  | { readonly kind: "signed-in"; readonly source: TokenSource }

/** Why a pasted token was not kept. */
export type TokenRefusal =
  /** It is empty, or holds spaces or control characters. */
  { readonly kind: "invalid-token"; readonly details: string | null }

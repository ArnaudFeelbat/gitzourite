/**
 * Why a port failed, in words the UI can act on:
 * - `unavailable`: nothing answered (the Tauri side, the network, GitHub);
 *   trying again may work.
 * - `not-found`: what was asked for does not exist (a repository, a commit).
 * - `conflict`: the repository's state forbids the operation for now.
 * - `rejected`: the other side refused it (a push, a protected branch).
 * - `unauthorized`: credentials are missing or refused.
 * - `invalid-response`: an answer arrived that the adapter could not parse.
 * - `git-missing`: no `git` executable to run.
 */
export const GATEWAY_ERROR_KINDS = [
  "unavailable",
  "not-found",
  "conflict",
  "rejected",
  "unauthorized",
  "invalid-response",
  "git-missing",
] as const

export type GatewayErrorKind = (typeof GATEWAY_ERROR_KINDS)[number]

/**
 * The only way a port fails. Adapters turn every transport failure into one,
 * and the UI maps its kind to a translated message, never showing a raw
 * message or stack.
 */
export class GatewayError extends Error {
  override readonly name = "GatewayError"
  readonly kind: GatewayErrorKind

  constructor(kind: GatewayErrorKind, options?: ErrorOptions) {
    super(`Gateway failed: ${kind}`, options)
    this.kind = kind
  }
}

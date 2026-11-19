/**
 * Why a port failed, in words the UI can act on:
 * - `unavailable`: nothing answered (the Tauri side, the network, GitHub);
 *   trying again may work.
 * - `not-found`: what was asked for does not exist (a repository, a commit).
 * - `conflict`: the repository's state forbids the operation for now.
 * - `rejected`: the other side refused it (a push, a protected branch).
 * - `unauthorized`: credentials are missing or refused.
 * - `rate-limited`: the other side (GitHub) refuses more calls for a while;
 *   trying again later will work.
 * - `invalid-response`: an answer arrived that the adapter could not parse.
 * - `git-missing`: no `git` executable to run.
 * - `failed`: git ran and failed for a reason only its own output explains.
 */
export const GATEWAY_ERROR_KINDS = [
  "unavailable",
  "not-found",
  "conflict",
  "rejected",
  "unauthorized",
  "rate-limited",
  "invalid-response",
  "git-missing",
  "failed",
] as const

export type GatewayErrorKind = (typeof GATEWAY_ERROR_KINDS)[number]

/**
 * The only way a port fails. Adapters turn every transport failure into one,
 * and the UI maps its kind to a translated message, never showing a raw
 * message or stack.
 */
interface GatewayErrorOptions extends ErrorOptions {
  /**
   * What the other side said, such as git's stderr: shown only in a
   * collapsible details area, since it is what a developer needs.
   */
  readonly details?: string | null
}

export class GatewayError extends Error {
  override readonly name = "GatewayError"
  readonly kind: GatewayErrorKind
  readonly details: string | null

  constructor(kind: GatewayErrorKind, options?: GatewayErrorOptions) {
    super(`Gateway failed: ${kind}`, options)
    this.kind = kind
    this.details = options?.details ?? null
  }
}

import type { GatewayError } from "@/shared/application"
import { assertNever } from "@/shared/domain"

import type { GitHubSignIn } from "../../domain/credentials"
import type {
  GitHubRepository,
  RemoteOrigin,
} from "../../domain/github-repository"
import type { PullRequestSummary } from "../../domain/pull-request"

/** Where one read stands, as a query reports it. */
export type Answer<Value> =
  | { readonly status: "pending" }
  | { readonly status: "error"; readonly error: GatewayError }
  | { readonly status: "success"; readonly data: Value }

/** What the sidebar shows of a repository's pull requests. */
export type PullRequestListing =
  | { readonly kind: "reading" }
  /** `origin` could not be read: git failed. */
  | { readonly kind: "origin-failed"; readonly error: GatewayError }
  | { readonly kind: "no-origin" }
  | { readonly kind: "other-host" }
  | { readonly kind: "signed-out" }
  /** GitHub, or the token's store, did not answer as hoped. */
  | { readonly kind: "failed"; readonly error: GatewayError }
  | {
      readonly kind: "listed"
      readonly gitHub: GitHubRepository
      /** Empty when nothing is open. */
      readonly pullRequests: readonly PullRequestSummary[]
    }

/**
 * The listing, from the three reads it waits on in turn: `origin`, then
 * whether the app can call GitHub, then the open pull requests.
 */
export function listingOf(
  origin: Answer<RemoteOrigin>,
  signIn: Answer<GitHubSignIn>,
  open: Answer<readonly PullRequestSummary[]>
): PullRequestListing {
  if (origin.status !== "success") {
    return origin.status === "pending"
      ? { kind: "reading" }
      : { kind: "origin-failed", error: origin.error }
  }
  switch (origin.data.kind) {
    case "no-origin":
      return { kind: "no-origin" }
    case "other-host":
      return { kind: "other-host" }
    case "github":
      return listingOnGitHub(origin.data.repository, signIn, open)
    default:
      return assertNever(origin.data)
  }
}

function listingOnGitHub(
  gitHub: GitHubRepository,
  signIn: Answer<GitHubSignIn>,
  open: Answer<readonly PullRequestSummary[]>
): PullRequestListing {
  if (signIn.status !== "success") {
    return signIn.status === "pending"
      ? { kind: "reading" }
      : { kind: "failed", error: signIn.error }
  }
  if (signIn.data.kind === "signed-out") {
    return { kind: "signed-out" }
  }
  switch (open.status) {
    case "pending":
      return { kind: "reading" }
    case "error":
      return { kind: "failed", error: open.error }
    case "success":
      return { kind: "listed", gitHub, pullRequests: open.data }
    default:
      return assertNever(open)
  }
}

/** The GitHub repository `origin` names, once known. */
export function gitHubOf(
  origin: RemoteOrigin | undefined
): GitHubRepository | null {
  return origin?.kind === "github" ? origin.repository : null
}

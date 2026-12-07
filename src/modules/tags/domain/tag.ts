import type { CommitSha } from "@/modules/history"
import { branchNameProblem, type Brand } from "@/shared/domain"

/** A tag's name, as git accepts one after `refs/tags/`: `v1.0`. */
export type TagName = Brand<string, "TagName">

/**
 * A tag's name follows a branch's rules but one: `HEAD` is a valid tag,
 * however unwise. Rust has the final word.
 */
export function parseTagName(text: string): TagName | null {
  const problem = branchNameProblem(text)
  // The brand is what this parser exists to give.
  return problem === null || problem.kind === "reserved"
    ? (text as TagName)
    : null
}

/** A local tag and the commit it names, an annotated tag peeled. */
export interface Tag {
  readonly name: TagName
  readonly target: CommitSha
}

/** Where a tag is deleted: here, on `origin`, or both. */
export type TagPlace = "local" | "origin" | "everywhere"

/** The remote a tag is deleted on. */
export const TAG_REMOTE = "origin"

export interface DeleteTagRequest {
  readonly name: TagName
  readonly place: TagPlace
}

/** Git's words, for the collapsible details. */
type Details = string | null

/**
 * Why a tag was not deleted. Nothing was: on both places, `origin` goes
 * first and the local tag only after it.
 */
export type DeleteTagFailure =
  /** There is no local tag of that name (any more). */
  | { readonly kind: "not-found" }
  /** `origin` does not hold the tag. */
  | { readonly kind: "not-on-origin" }
  /** The repository has no `origin` remote. */
  | { readonly kind: "no-remote" }
  /** `origin` refused: a protected tag, or a hook. */
  | { readonly kind: "rejected"; readonly details: Details }
  | { readonly kind: "auth-failed"; readonly details: Details }
  | { readonly kind: "network"; readonly details: Details }

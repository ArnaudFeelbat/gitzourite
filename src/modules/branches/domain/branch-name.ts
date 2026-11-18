import type { Brand } from "@/shared/domain"

/** A local or remote branch's name, as git accepts one: `feat/x`. */
export type BranchName = Brand<string, "BranchName">

/**
 * Why git would refuse a name, after `git check-ref-format --branch`, so the
 * create dialog can say it while the name is typed. Rust has the final word.
 */
export type BranchNameProblem =
  | { readonly kind: "empty" }
  | { readonly kind: "starts-with-dash" }
  | { readonly kind: "whitespace" }
  | { readonly kind: "forbidden-character"; readonly character: string }
  | { readonly kind: "double-dot" }
  | { readonly kind: "misplaced-slash" }
  | { readonly kind: "misplaced-dot" }
  | { readonly kind: "lock-suffix" }
  | { readonly kind: "at-brace" }
  | { readonly kind: "reserved" }

// git-check-ref-format(1): these never appear in a ref name.
const FORBIDDEN_CHARACTERS = ["~", "^", ":", "?", "*", "[", "\\"] as const
const LOCK_SUFFIX = ".lock"
// "@" alone means HEAD, and git refuses a branch called HEAD.
const RESERVED_NAMES: readonly string[] = ["@", "HEAD"]
const DELETE_CHARACTER = 0x7f
const FIRST_PRINTABLE = 0x20

function hasControlOrSpace(text: string): boolean {
  for (const character of text) {
    const code = character.codePointAt(0) ?? 0
    if (code <= FIRST_PRINTABLE || code === DELETE_CHARACTER) {
      return true
    }
  }
  return false
}

function componentProblem(component: string): BranchNameProblem | null {
  if (component === "") {
    return { kind: "misplaced-slash" }
  }
  if (component.startsWith(".")) {
    return { kind: "misplaced-dot" }
  }
  if (component.endsWith(LOCK_SUFFIX)) {
    return { kind: "lock-suffix" }
  }
  return null
}

/** The first rule of git's that `text` breaks, or null when it breaks none. */
export function branchNameProblem(text: string): BranchNameProblem | null {
  if (text === "") {
    return { kind: "empty" }
  }
  if (text.startsWith("-")) {
    return { kind: "starts-with-dash" }
  }
  if (hasControlOrSpace(text)) {
    return { kind: "whitespace" }
  }
  const forbidden = FORBIDDEN_CHARACTERS.find((character) =>
    text.includes(character)
  )
  if (forbidden !== undefined) {
    return { kind: "forbidden-character", character: forbidden }
  }
  if (text.includes("..")) {
    return { kind: "double-dot" }
  }
  if (text.includes("@{")) {
    return { kind: "at-brace" }
  }
  if (RESERVED_NAMES.includes(text)) {
    return { kind: "reserved" }
  }
  if (text.endsWith(".")) {
    return { kind: "misplaced-dot" }
  }
  for (const component of text.split("/")) {
    const problem = componentProblem(component)
    if (problem !== null) {
      return problem
    }
  }
  return null
}

export function parseBranchName(text: string): BranchName | null {
  // The brand is what this parser exists to give.
  return branchNameProblem(text) === null ? (text as BranchName) : null
}

/** Branches git and the hosts treat as the shared line: never force-pushed. */
const PROTECTED_BRANCHES: readonly string[] = ["main", "master"]

export function isProtectedBranch(name: BranchName): boolean {
  return PROTECTED_BRANCHES.includes(name)
}

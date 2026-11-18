import { parseBranchName, type BranchName } from "@/modules/branches"
import type { Head } from "@/modules/repositories"

/** The branch HEAD is on; null when it is detached or has no commit yet. */
export function currentBranchOf(head: Head): BranchName | null {
  return head.kind === "branch" ? parseBranchName(head.name) : null
}

/** How a sentence names where a merge or a pull lands: the branch, or HEAD. */
export function intoLabel(into: BranchName | null): string {
  return into ?? "HEAD"
}

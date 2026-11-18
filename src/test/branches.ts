import {
  parseBranchName,
  type BranchName,
} from "@/modules/branches/domain/branch-name"
import type { RepositoryPath } from "@/modules/repositories"
import { parseRepositoryPath } from "@/modules/repositories/domain/path"

/** A branch name a test knows is valid. */
export function branch(text: string): BranchName {
  const name = parseBranchName(text)
  if (name === null) throw new Error(`fixture: ${text}`)
  return name
}

/** A fictional repository of the mocks' machine, by name. */
export function fictionalRepository(name: string): RepositoryPath {
  const path = parseRepositoryPath(`/Users/vous/Projets/${name}`)
  if (path === null) throw new Error("fixture")
  return path
}

import { parseCommitSha, type CommitSha } from "@/modules/history"
import type { MockGitRepository } from "@/shared/infrastructure/mock/mock-git-world"
import type { MockCommit } from "@/shared/infrastructure/mock/mock-git-types"

/** A commit id a test knows is well-formed. */
export function commitSha(text: string): CommitSha {
  const sha = parseCommitSha(text)
  if (sha === null) throw new Error(`fixture: ${text}`)
  return sha
}

/** The commits of a fictional repository that HEAD lacks and are no merge. */
export function commitsHeadLacks(
  repository: MockGitRepository
): readonly MockCommit[] {
  const head = repository.headSha
  if (head === null) throw new Error("fixture: no HEAD")
  return repository.commits.filter(
    ({ sha, parents }) =>
      parents.length === 1 && !repository.isAncestor(sha, head)
  )
}

/** Whether a commit changes the file the mock's cherry-picks stop on. */
export function changesPackageJson({ files }: MockCommit): boolean {
  return files.some(({ path }) => path === "package.json")
}

/**
 * The seed's two branches left open, named by the seed: the one behind its
 * remote branch, and the one whose remote has a commit pushed by others
 * while it has one of its own.
 */
export function openBranches(repository: MockGitRepository): {
  readonly behind: string
  readonly ahead: string
} {
  const against = (
    remoteOf: (
      remote: string,
      name: string
    ) => { readonly tip: string } | undefined,
    wanted: (ahead: number, behind: number) => boolean
  ) =>
    repository.localBranches.find(({ tip, upstream }) => {
      const remote =
        upstream === null ? undefined : remoteOf(upstream.remote, upstream.name)
      if (remote === undefined) return false
      const { ahead, behind } = repository.divergence(tip, remote.tip)
      return wanted(ahead, behind)
    })?.name
  const behind = against(
    (remote, name) => repository.remoteBranch(remote, name),
    (ahead, behind) => ahead === 0 && behind > 0
  )
  const ahead = against(
    (remote, name) => repository.remoteServerBranch(remote, name),
    (ahead, behind) => ahead > 0 && behind > 0
  )
  if (behind === undefined || ahead === undefined) throw new Error("fixture")
  return { behind, ahead }
}

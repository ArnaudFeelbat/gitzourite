import type { Repository } from "@/modules/repositories"
import type { GatewayError } from "@/shared/application"

import { useOpenPullRequest } from "./use-open-pull-request"
import { gitHubOf } from "./pull-request-listing"
import {
  useRepositoryOrigin,
  type PullRequestTarget,
} from "./use-pull-requests"

/** Which pull request the screen and the detail panel show, once known. */
export type PullRequestShown =
  /** None is open, or the one open belongs to another repository. */
  | { readonly kind: "none" }
  | { readonly kind: "reading" }
  | {
      readonly kind: "origin-failed"
      readonly error: GatewayError
      readonly retry: () => void
    }
  /** `origin` no longer names a GitHub repository. */
  | { readonly kind: "not-on-github" }
  | {
      readonly kind: "shown"
      readonly target: PullRequestTarget
      /** The file whose diff shows in the centre panel, if any. */
      readonly file: string | null
    }

/** The pull request open in the address, if it is `repository`'s. */
export function usePullRequestShown(
  repository: Repository | null
): PullRequestShown {
  const { open } = useOpenPullRequest()
  const ours = repository !== null && open?.repository === repository.path
  const origin = useRepositoryOrigin(ours ? repository.path : null)
  if (!ours) {
    return { kind: "none" }
  }
  if (origin.isPending) {
    return { kind: "reading" }
  }
  if (origin.isError) {
    return {
      kind: "origin-failed",
      error: origin.error,
      retry: () => {
        void origin.refetch()
      },
    }
  }
  const gitHub = gitHubOf(origin.data)
  return gitHub === null
    ? { kind: "not-on-github" }
    : {
        kind: "shown",
        target: { repository: repository.path, gitHub, number: open.number },
        file: open.file,
      }
}

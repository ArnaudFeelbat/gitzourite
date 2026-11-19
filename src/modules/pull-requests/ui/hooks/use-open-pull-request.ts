import { useNavigate, useSearchParams } from "react-router"

import { focusGraphState } from "@/modules/history"
import type { RepositoryPath } from "@/modules/repositories"

import type { PullRequestNumber } from "../../domain/pull-request"
import {
  openPullRequestFromSearch,
  PULL_REQUEST_PATH,
  withoutPullRequest,
  withPullRequest,
  withPullRequestFile,
  type OpenPullRequest,
} from "./pull-request-search"

export interface OpenPullRequestControls {
  /** The pull request shown in the centre panel, if any. */
  readonly open: OpenPullRequest | null
  /** Shows a pull request in place of the graph: a step Back undoes. */
  readonly openPullRequest: (
    repository: RepositoryPath,
    number: PullRequestNumber
  ) => void
  /** Shows one of its files' diff: a step Back undoes. */
  readonly openFile: (path: string) => void
  /** Back to the pull request from a file's diff. */
  readonly closeFile: () => void
  /** Back to the graph, its selection as it was. */
  readonly closePullRequest: () => void
}

export function useOpenPullRequest(): OpenPullRequestControls {
  const [search] = useSearchParams()
  const navigate = useNavigate()
  return {
    open: openPullRequestFromSearch(search),
    openPullRequest: (repository, number) => {
      void navigate({
        pathname: PULL_REQUEST_PATH,
        search: withPullRequest(search, repository, number).toString(),
      })
    },
    openFile: (path) => {
      void navigate({
        pathname: PULL_REQUEST_PATH,
        search: withPullRequestFile(search, path).toString(),
      })
    },
    closeFile: () => {
      void navigate(
        {
          pathname: PULL_REQUEST_PATH,
          search: withPullRequestFile(search, null).toString(),
        },
        { replace: true }
      )
    },
    closePullRequest: () => {
      void navigate(
        { pathname: "/", search: withoutPullRequest(search).toString() },
        // The graph takes the keyboard back, as after a commit's diff.
        { replace: true, state: focusGraphState }
      )
    },
  }
}

import type { RepositoryPath } from "@/modules/repositories"

import type { HistoryPage, HistoryQuery } from "../../domain/history-query"
import type { RepositoryRefs } from "../../domain/refs"

/**
 * The commits of a repository and the refs that name them. Fails by
 * rejecting with a GatewayError.
 */
export interface CommitHistory {
  /**
   * The page of the commits `query` selects that starts `skip` commits in,
   * newest first. Without text, every commit reachable from the local
   * branches, HEAD, and the remote branches and tags the query follows.
   * With text, a flat list: the commit whose id starts with it, then those
   * whose message or author contains it, case-insensitively.
   */
  page(
    repository: RepositoryPath,
    query: HistoryQuery,
    skip: number
  ): Promise<HistoryPage>
  refs(repository: RepositoryPath): Promise<RepositoryRefs>
}

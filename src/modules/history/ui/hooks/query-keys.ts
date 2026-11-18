import type { RepositoryPath } from "@/modules/repositories"

import type { HistoryQuery } from "../../domain/history-query"

/** The history module's query keys; Refresh invalidates through it. */
export const historyKeys = {
  all: () => ["history"] as const,
  repository: (path: RepositoryPath) => [...historyKeys.all(), path] as const,
  /** What moves when the repository does: its pages and refs. */
  live: (path: RepositoryPath) =>
    [...historyKeys.repository(path), "live"] as const,
  pages: (path: RepositoryPath, query: HistoryQuery) =>
    [...historyKeys.live(path), "pages", query] as const,
  refs: (path: RepositoryPath) => [...historyKeys.live(path), "refs"] as const,
}

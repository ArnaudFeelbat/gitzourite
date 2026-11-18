import { useActiveRepository } from "@/modules/repositories"

import { useInvalidateHistory } from "./use-history"

/** What the toolbar's Refresh reads again of the history. */
export function useHistoryRefresh(): () => Promise<void> {
  const repository = useActiveRepository()
  const invalidate = useInvalidateHistory()
  return () =>
    repository === null ? Promise.resolve() : invalidate(repository.path)
}

import { RouteError } from "@/shared/ui/components/route-error"
import type { GitZouriteModule, ScreenHandle } from "@/shared/ui/module"

import { CommitDetailPanel } from "./ui/components/commit-detail-panel"
import { HistoryProvider } from "./ui/components/history-provider"
import { useHistoryPalette } from "./ui/hooks/use-history-palette"
import { useHistoryRefresh } from "./ui/hooks/use-history-refresh"
import { HistoryPage } from "./ui/pages/history-page"

export const historyModule: GitZouriteModule = {
  routes: [
    {
      index: true,
      element: <HistoryPage />,
      errorElement: <RouteError />,
      handle: { detailPanel: <CommitDetailPanel /> } satisfies ScreenHandle,
    },
  ],
  Provider: HistoryProvider,
  usePaletteSection: useHistoryPalette,
  useRefresh: useHistoryRefresh,
}

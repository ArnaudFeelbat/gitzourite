import { RouteError } from "@/shared/ui/components/route-error"
import type { GitZouriteModule, ScreenHandle } from "@/shared/ui/module"

import { WorkingCopyProvider } from "./ui/components/working-copy-provider"
import { useStagingDetailPanel } from "./ui/hooks/use-staging-detail-panel"
import { useWipRow } from "./ui/hooks/use-wip-row"
import { useWorkingCopyPalette } from "./ui/hooks/use-working-copy-palette"
import { useWorkingCopyRefresh } from "./ui/hooks/use-working-copy"
import { CHANGES_PATH } from "./ui/hooks/working-copy-search"
import { WorkingDiffPage } from "./ui/pages/working-diff-page"

export const workingCopyModule: GitZouriteModule = {
  routes: [
    {
      // A working-copy file's diff, in place of the graph; the staging
      // area stays in the detail panel.
      path: CHANGES_PATH,
      element: <WorkingDiffPage />,
      errorElement: <RouteError />,
      handle: { useDetailPanel: useStagingDetailPanel } satisfies ScreenHandle,
    },
  ],
  Provider: WorkingCopyProvider,
  usePaletteSection: useWorkingCopyPalette,
  useRefresh: useWorkingCopyRefresh,
  useGraphPinnedRows: useWipRow,
}

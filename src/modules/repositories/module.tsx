import { RouteError } from "@/shared/ui/components/route-error"
import type { GitZouriteModule } from "@/shared/ui/module"

import { RepositoryDialogs } from "./ui/components/repository-dialogs"
import { useRepositoryPalette } from "./ui/hooks/use-repository-palette"
import { WorkspacePage } from "./ui/pages/workspace-page"

export const repositoriesModule: GitZouriteModule = {
  routes: [
    {
      index: true,
      element: <WorkspacePage />,
      errorElement: <RouteError />,
    },
  ],
  Provider: RepositoryDialogs,
  usePaletteSection: useRepositoryPalette,
}

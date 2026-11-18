import type { RouteObject } from "react-router"

import {
  RouteNotFound,
  StandaloneRouteError,
} from "@/shared/ui/components/route-error"

import { AppLayout } from "./app-layout"
import { BranchMenuActionsProvider } from "./branch-menu-actions-provider"
import { CommitMenuActionsProvider } from "./commit-menu-actions-provider"
import { GraphPinnedRowsProvider } from "./graph-pinned-rows-provider"
import { ModuleProviders } from "./module-providers"
import { GITZOURITE_MODULES } from "./modules"
import { ReloadRepositoryProvider } from "./reload-repository-provider"
import { WorkInProgressSectionsProvider } from "./work-in-progress-sections-provider"

/**
 * The shell and every module's screens. Each screen route has its own error
 * boundary, so a failing screen keeps the toolbar and panels around it; only
 * a crash of the shell itself takes the window.
 */
export function createAppRoutes(): RouteObject[] {
  return [
    {
      path: "/",
      element: (
        <ReloadRepositoryProvider>
          <ModuleProviders>
            <GraphPinnedRowsProvider>
              <BranchMenuActionsProvider>
                <CommitMenuActionsProvider>
                  <WorkInProgressSectionsProvider>
                    <AppLayout />
                  </WorkInProgressSectionsProvider>
                </CommitMenuActionsProvider>
              </BranchMenuActionsProvider>
            </GraphPinnedRowsProvider>
          </ModuleProviders>
        </ReloadRepositoryProvider>
      ),
      errorElement: <StandaloneRouteError />,
      children: [
        ...GITZOURITE_MODULES.flatMap((module) => module.routes),
        { path: "*", element: <RouteNotFound /> },
      ],
    },
  ]
}

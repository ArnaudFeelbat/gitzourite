import type { RouteObject } from "react-router"

import {
  RouteNotFound,
  StandaloneRouteError,
} from "@/shared/ui/components/route-error"

import { AppLayout } from "./app-layout"
import { ModuleProviders } from "./module-providers"
import { GITZOURITE_MODULES } from "./modules"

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
        <ModuleProviders>
          <AppLayout />
        </ModuleProviders>
      ),
      errorElement: <StandaloneRouteError />,
      children: [
        ...GITZOURITE_MODULES.flatMap((module) => module.routes),
        { path: "*", element: <RouteNotFound /> },
      ],
    },
  ]
}

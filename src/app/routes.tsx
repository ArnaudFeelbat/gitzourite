import type { RouteObject } from "react-router"

import {
  RouteError,
  RouteNotFound,
  StandaloneRouteError,
} from "@/shared/ui/components/route-error"

import { AppLayout } from "./app-layout"
import { NoRepository } from "./no-repository"

/**
 * The shell and its screens. Each screen route has its own error boundary,
 * so a failing screen keeps the toolbar and panels around it; only a crash of
 * the shell itself takes the window.
 */
export function createAppRoutes(): RouteObject[] {
  return [
    {
      path: "/",
      element: <AppLayout />,
      errorElement: <StandaloneRouteError />,
      children: [
        {
          index: true,
          element: <NoRepository />,
          errorElement: <RouteError />,
        },
        { path: "*", element: <RouteNotFound /> },
      ],
    },
  ]
}

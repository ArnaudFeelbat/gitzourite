import { render } from "@testing-library/react"
import { createMemoryRouter, RouterProvider } from "react-router"

import { AppProviders } from "@/app/app-providers"
import { createQueryClient } from "@/app/query-client"
import { createAppRoutes } from "@/app/routes"
import {
  createContainer,
  type ContainerOverrides,
} from "@/composition/container"

import { instantRepositories } from "./repositories"

/**
 * The whole app at `path`, on the mock adapters, as a user would see it.
 * The repositories answer at once and start with nothing open unless
 * `overrides` say otherwise.
 */
export function renderApp(
  path = "/",
  overrides: ContainerOverrides = {}
): ReturnType<typeof render> {
  const router = createMemoryRouter(createAppRoutes(), {
    initialEntries: [path],
  })
  return render(
    <AppProviders
      container={createContainer(
        { dataSource: "mock" },
        { repositories: instantRepositories(), ...overrides }
      )}
      queryClient={createQueryClient()}
    >
      <RouterProvider router={router} />
    </AppProviders>
  )
}

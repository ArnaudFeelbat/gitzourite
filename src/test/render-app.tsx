import { render } from "@testing-library/react"
import { createMemoryRouter, RouterProvider } from "react-router"

import { AppProviders } from "@/app/app-providers"
import { createQueryClient } from "@/app/query-client"
import { createAppRoutes } from "@/app/routes"
import {
  createContainer,
  type ContainerOverrides,
} from "@/composition/container"
import { instantClock } from "@/shared/infrastructure/mock/mock-clock"
import {
  createMockEnvironment,
  type MockEnvironment,
} from "@/shared/infrastructure/mock/mock-environment"

import { instantRepositories } from "./repositories"

/** A fresh fictional world whose mocks answer at once, for one test. */
export function instantMocks(): MockEnvironment {
  return createMockEnvironment(instantClock)
}

/**
 * The whole app at `path`, on the mock adapters, as a user would see it.
 * Every mock answers at once, on a world of its own unless `mocks` is
 * given, and nothing is open unless `overrides` say otherwise.
 */
export function renderApp(
  path = "/",
  overrides: ContainerOverrides = {},
  mocks: MockEnvironment = instantMocks()
): ReturnType<typeof render> {
  const router = createMemoryRouter(createAppRoutes(), {
    initialEntries: [path],
  })
  return render(
    <AppProviders
      container={createContainer(
        { dataSource: "mock" },
        { repositories: instantRepositories(), ...overrides },
        mocks
      )}
      queryClient={createQueryClient()}
      tooltipDelayMs={0}
    >
      <RouterProvider router={router} />
    </AppProviders>
  )
}

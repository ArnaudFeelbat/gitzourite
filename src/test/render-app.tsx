import { render } from "@testing-library/react"
import { createMemoryRouter, RouterProvider } from "react-router"

import { AppProviders } from "@/app/app-providers"
import { createQueryClient } from "@/app/query-client"
import { createAppRoutes } from "@/app/routes"
import { createContainer } from "@/composition/container"

/** The whole app at `path`, on the mock adapters, as a user would see it. */
export function renderApp(path = "/"): ReturnType<typeof render> {
  const router = createMemoryRouter(createAppRoutes(), {
    initialEntries: [path],
  })
  return render(
    <AppProviders
      container={createContainer({ dataSource: "mock" })}
      queryClient={createQueryClient()}
    >
      <RouterProvider router={router} />
    </AppProviders>
  )
}

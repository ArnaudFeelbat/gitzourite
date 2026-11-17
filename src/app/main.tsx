import { StrictMode } from "react"
import { createRoot } from "react-dom/client"
import { createBrowserRouter, RouterProvider } from "react-router"

import "@/index.css"
import "./i18n"
import { appConfig } from "@/composition/config"
import { createContainer } from "@/composition/container"

import { AppProviders } from "./app-providers"
import { createQueryClient } from "./query-client"
import { createAppRoutes } from "./routes"

const rootElement = document.getElementById("root")
if (rootElement === null) {
  throw new Error("index.html has no #root element to mount the app into")
}

createRoot(rootElement).render(
  <StrictMode>
    <AppProviders
      container={createContainer(appConfig)}
      queryClient={createQueryClient()}
    >
      <RouterProvider router={createBrowserRouter(createAppRoutes())} />
    </AppProviders>
  </StrictMode>
)

import { createContext, useContext } from "react"

import type { Container } from "./container"

// The provider lives in container-provider.tsx, so that each module exports
// either components or hooks, which Fast Refresh needs.
export const ContainerContext = createContext<Container | null>(null)

/** The UI's only way to services, always wrapped in a module's hooks. */
export function useContainer(): Container {
  const container = useContext(ContainerContext)
  if (container === null) {
    throw new Error("useContainer must be used inside <ContainerProvider>")
  }
  return container
}

import { QueryClientProvider, type QueryClient } from "@tanstack/react-query"
import type { ReactNode } from "react"

import type { Container } from "@/composition/container"
import { ContainerProvider } from "@/composition/container-provider"
import { ThemeProvider } from "@/shared/ui/components/theme-provider"

interface AppProvidersProps {
  readonly container: Container
  readonly queryClient: QueryClient
  readonly children: ReactNode
}

/** What every screen needs around it; main.tsx and the tests share it. */
export function AppProviders({
  container,
  queryClient,
  children,
}: AppProvidersProps) {
  return (
    <ThemeProvider>
      <ContainerProvider container={container}>
        <QueryClientProvider client={queryClient}>
          {children}
        </QueryClientProvider>
      </ContainerProvider>
    </ThemeProvider>
  )
}

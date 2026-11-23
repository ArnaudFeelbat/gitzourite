import { QueryClientProvider, type QueryClient } from "@tanstack/react-query"
import type { ReactNode } from "react"

import type { Container } from "@/composition/container"
import { ContainerProvider } from "@/composition/container-provider"
import { ThemeProvider } from "@/shared/ui/components/theme-provider"
import { TooltipProvider } from "@/shared/ui/components/ui/tooltip"

/** A tooltip waits this long under the pointer, so passing over a control shows nothing. */
export const TOOLTIP_OPEN_DELAY_MS = 1000

interface AppProvidersProps {
  readonly container: Container
  readonly queryClient: QueryClient
  /** The tests open tooltips at once rather than wait for the real delay. */
  readonly tooltipDelayMs?: number
  readonly children: ReactNode
}

/** What every screen needs around it; main.tsx and the tests share it. */
export function AppProviders({
  container,
  queryClient,
  tooltipDelayMs = TOOLTIP_OPEN_DELAY_MS,
  children,
}: AppProvidersProps) {
  return (
    <ThemeProvider>
      <ContainerProvider container={container}>
        <QueryClientProvider client={queryClient}>
          <TooltipProvider delay={tooltipDelayMs}>{children}</TooltipProvider>
        </QueryClientProvider>
      </ContainerProvider>
    </ThemeProvider>
  )
}

import { QueryClient } from "@tanstack/react-query"

import type { GatewayError } from "@/shared/application"

declare module "@tanstack/react-query" {
  interface Register {
    // Ports reject with GatewayError only, so every `error` is typed.
    defaultError: GatewayError
  }
}

const MAX_RETRIES = 2

export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        // Only a side that does not answer may come back by itself; retrying
        // a refusal, a conflict or a missing git only delays the message.
        retry: (failureCount, error) =>
          error.kind === "unavailable" && failureCount < MAX_RETRIES,
      },
    },
  })
}

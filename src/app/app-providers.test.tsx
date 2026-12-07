import { useQueryClient, type QueryClient } from "@tanstack/react-query"
import { render, screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import { createContainer, type Container } from "@/composition/container"
import { useContainer } from "@/composition/container-context"

import { AppProviders } from "./app-providers"
import { createQueryClient } from "./query-client"
import { instantMocks } from "@/test/render-app"

// Harness: says whether it reached the very container and query client given.
function Probe({
  container,
  queryClient,
}: {
  readonly container: Container
  readonly queryClient: QueryClient
}) {
  const reachedContainer = useContainer()
  const reachedQueryClient = useQueryClient()
  const reached =
    reachedContainer === container && reachedQueryClient === queryClient
  return <p>{reached ? "reached" : "missed"}</p>
}

describe("AppProviders", () => {
  it("gives every screen the container and the query client", () => {
    const container = createContainer(
      { dataSource: "mock" },
      {},
      instantMocks()
    )
    const queryClient = createQueryClient()

    render(
      <AppProviders container={container} queryClient={queryClient}>
        <Probe container={container} queryClient={queryClient} />
      </AppProviders>
    )

    expect(screen.getByText("reached")).toBeInTheDocument()
  })
})

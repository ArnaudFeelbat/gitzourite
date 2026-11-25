import { act, render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { createContainer } from "@/composition/container"
import { Button } from "@/shared/ui/components/ui/button"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/shared/ui/components/ui/tooltip"

import { HOVER_OPEN_DELAY_MS } from "@/shared/ui/lib/hover-delay"

import { AppProviders } from "./app-providers"
import { createQueryClient } from "./query-client"
import { instantMocks } from "@/test/render-app"

describe("AppProviders", () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it("opens a tooltip only after the pointer rests for a second", async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    render(
      <AppProviders
        container={createContainer({ dataSource: "mock" }, {}, instantMocks())}
        queryClient={createQueryClient()}
      >
        <Tooltip>
          <TooltipTrigger render={<Button>Fetch</Button>} />
          <TooltipContent>Fetch every remote</TooltipContent>
        </Tooltip>
      </AppProviders>
    )

    await user.hover(screen.getByRole("button", { name: "Fetch" }))
    act(() => {
      vi.advanceTimersByTime(HOVER_OPEN_DELAY_MS - 100)
    })
    expect(screen.queryByText("Fetch every remote")).not.toBeInTheDocument()

    act(() => {
      vi.advanceTimersByTime(100)
    })
    expect(await screen.findByText("Fetch every remote")).toBeInTheDocument()
  })
})

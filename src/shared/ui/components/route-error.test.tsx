import { render, screen } from "@testing-library/react"
import { createMemoryRouter, RouterProvider } from "react-router"
import { describe, expect, it, vi } from "vitest"

import { GatewayError } from "@/shared/application"

import { RouteError } from "./route-error"

function renderThrowing(error: Error) {
  // React reports the render error before the boundary takes it.
  vi.spyOn(console, "error").mockImplementation(() => undefined)
  const Throwing = () => {
    throw error
  }
  const router = createMemoryRouter([
    { path: "/", element: <Throwing />, errorElement: <RouteError /> },
  ])
  render(<RouterProvider router={router} />)
}

describe("RouteError", () => {
  it("gives a GatewayError its translated sentence, never its message", async () => {
    renderThrowing(new GatewayError("git-missing"))

    expect(
      await screen.findByText(
        "Git est introuvable. Installez-le, puis relancez GitZourite."
      )
    ).toBeInTheDocument()
    expect(screen.queryByText(/Gateway failed/)).not.toBeInTheDocument()
  })

  it("hides any other crash behind a generic sentence and a reload", async () => {
    renderThrowing(new TypeError("x is undefined"))

    expect(
      await screen.findByRole("heading", {
        name: "Cet écran a rencontré un problème",
      })
    ).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Recharger" })).toBeEnabled()
    expect(screen.queryByText(/x is undefined/)).not.toBeInTheDocument()
  })
})

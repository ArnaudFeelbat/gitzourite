import { renderHook } from "@testing-library/react"
import type { ReactNode } from "react"
import { describe, expect, it } from "vitest"

import {
  ReloadRepositoryContext,
  useReloadRepository,
} from "./use-reload-repository"

describe("useReloadRepository", () => {
  it("gives what the app provides", () => {
    const reload = () => Promise.resolve()
    const wrapper = ({ children }: { readonly children: ReactNode }) => (
      <ReloadRepositoryContext value={reload}>
        {children}
      </ReloadRepositoryContext>
    )

    const { result } = renderHook(useReloadRepository, { wrapper })

    expect(result.current).toBe(reload)
  })

  it("is a bug outside the app's provider", () => {
    expect(() => renderHook(useReloadRepository)).toThrow(
      "useReloadRepository must be used inside <ReloadRepositoryProvider>"
    )
  })
})

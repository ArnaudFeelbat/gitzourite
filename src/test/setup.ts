import "@testing-library/jest-dom/vitest"
import { cleanup } from "@testing-library/react"
import { afterEach } from "vitest"

// Tests import `describe`/`it` explicitly, so Testing Library cannot register
// its own cleanup: unmount what each test rendered here.
afterEach(() => {
  cleanup()
})

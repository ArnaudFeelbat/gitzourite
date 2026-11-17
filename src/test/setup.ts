import "@testing-library/jest-dom/vitest"
import { cleanup } from "@testing-library/react"
import i18n from "i18next"
import { afterEach, vi } from "vitest"

import "@/app/i18n"

import { installMatchMedia } from "./media-query"

const noop = (): void => undefined

// jsdom implements none of these, and the theme provider, cmdk, the resizable
// panels and Base UI's popups reach for them. Assigned without casts: each
// stub is complete, or defined as a property the type checker does not see.
installMatchMedia(() => false)
globalThis.ResizeObserver = class {
  observe = noop
  unobserve = noop
  disconnect = noop
}
Element.prototype.hasPointerCapture = () => false
Element.prototype.setPointerCapture = noop
Element.prototype.releasePointerCapture = noop
Element.prototype.scrollIntoView = noop
Element.prototype.getAnimations = () => []

// Tests import `describe`/`it` explicitly, so Testing Library cannot register
// its own cleanup. Puts back what a test can leave outside its own render.
afterEach(async () => {
  cleanup()
  vi.restoreAllMocks()
  await i18n.changeLanguage("fr")
  localStorage.clear()
  document.documentElement.removeAttribute("class")
})

import "@testing-library/jest-dom/vitest"
import { cleanup, configure } from "@testing-library/react"
import i18n from "i18next"
import { toast } from "sonner"
import { afterEach, vi } from "vitest"

import "@/app/i18n"

import { installMatchMedia } from "./media-query"

const noop = (): void => undefined

// UI tests mount the whole shell in jsdom, several files at once. On a busy
// machine the first render of a screen outlasts Testing Library's default
// second, failing tests that are right; a slower wait still fails a screen
// that never comes.
configure({ asyncUtilTimeout: 5000 })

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
  // sonner keeps its toasts in module state and replays every one not yet
  // dismissed to the next Toaster: unmounted, the last test's toasts never
  // time out, so the next test would find them beside its own.
  toast.dismiss()
  vi.restoreAllMocks()
  await i18n.changeLanguage("fr")
  localStorage.clear()
  document.documentElement.removeAttribute("class")
})

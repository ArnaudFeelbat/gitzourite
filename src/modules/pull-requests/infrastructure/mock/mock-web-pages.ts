import { GatewayError } from "@/shared/application"
import type { MockClock } from "@/shared/infrastructure/mock/mock-clock"

import type { WebPages } from "../../application/ports/web-pages"

/** As quick as asking macOS to open a URL. */
const MOCK_OPEN_LATENCY = 20
/** The host must come right after the scheme, as Rust requires. */
const HTTPS_START = /^https:\/\/[^/\\]/i
const WHITESPACE_OR_CONTROL = /[\s\p{Cc}]/u

/** What shows an opened page; nothing by default, so tests stay pure. */
type PageViewer = (url: string) => void

/**
 * In `pnpm dev`, outside Tauri: a tab of the browser the app runs in, so
 * links still lead somewhere. Without an opener or a referrer, as the
 * system browser would show it.
 */
export const showInBrowserTab: PageViewer = (url) => {
  window.open(url, "_blank", "noopener,noreferrer")
}

/**
 * Records the pages opened, refusing what src-tauri/src/web_page.rs
 * refuses, and hands each one to `viewer`.
 */
export class MockWebPages implements WebPages {
  readonly #clock: MockClock
  readonly #viewer: PageViewer
  readonly #opened: string[] = []

  constructor(clock: MockClock, viewer: PageViewer = () => undefined) {
    this.#clock = clock
    this.#viewer = viewer
  }

  /** The URLs opened so far, oldest first. */
  get opened(): readonly string[] {
    return [...this.#opened]
  }

  async open(url: string): Promise<void> {
    await this.#clock.sleep(MOCK_OPEN_LATENCY)
    if (!isHttpsUrl(url)) {
      throw new GatewayError("rejected", {
        details: "only an https:// URL to a host is opened",
      })
    }
    this.#opened.push(url)
    this.#viewer(url)
  }
}

function isHttpsUrl(text: string): boolean {
  if (
    !HTTPS_START.test(text) ||
    WHITESPACE_OR_CONTROL.test(text) ||
    !URL.canParse(text)
  ) {
    return false
  }
  const url = new URL(text)
  return (
    url.protocol === "https:" &&
    url.username === "" &&
    url.password === "" &&
    url.hostname !== ""
  )
}

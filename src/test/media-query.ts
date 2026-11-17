/**
 * The part of MediaQueryList the app reads (`matches`, `media` and "change"
 * events), without the deprecated `addListener` pair a full implementation
 * would have to declare.
 */
class FakeMediaQueryList extends EventTarget {
  readonly media: string
  onchange = null
  readonly #matches: () => boolean

  constructor(media: string, matches: () => boolean) {
    super()
    this.media = media
    this.#matches = matches
  }

  get matches(): boolean {
    return this.#matches()
  }
}

/**
 * Replaces jsdom's missing `window.matchMedia`. Defined as a property, so the
 * partial list above needs no cast to stand for a MediaQueryList. Returns the
 * function that tells every list created so far that its answer changed.
 */
export function installMatchMedia(
  matches: (query: string) => boolean
): () => void {
  const lists: FakeMediaQueryList[] = []
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    writable: true,
    value: (query: string) => {
      const list = new FakeMediaQueryList(query, () => matches(query))
      lists.push(list)
      return list
    },
  })
  return () => {
    for (const list of lists) {
      list.dispatchEvent(new Event("change"))
    }
  }
}

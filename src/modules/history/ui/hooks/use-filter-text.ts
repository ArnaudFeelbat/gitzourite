import { useEffect, useRef, useState } from "react"

import type { HistoryQuery } from "../../domain/history-query"

/** How long typing must pause before the history is searched. */
const FILTER_DEBOUNCE_MS = 300

export interface FilterText {
  /** What the field shows, ahead of the query while typing. */
  readonly text: string
  /** Typing: the history is searched once it pauses. */
  readonly typeText: (text: string) => void
  /**
   * Changes the query at once, from wherever (the field's clear, the empty
   * state's, a toggle), and drops a search still waiting on typing, which
   * would otherwise bring the old text back.
   */
  readonly setQuery: (query: HistoryQuery) => void
}

/** The filter's text and query, kept in step through one debounce. */
export function useFilterText(
  query: HistoryQuery,
  applyQuery: (query: HistoryQuery) => void
): FilterText {
  const [text, setText] = useState(query.text)
  const pending = useRef<ReturnType<typeof setTimeout> | null>(null)

  const cancelPending = () => {
    if (pending.current !== null) {
      clearTimeout(pending.current)
      pending.current = null
    }
  }
  // The debounce is a timer, outside React: it must not fire after the
  // history is gone.
  useEffect(() => cancelPending, [])

  return {
    text,
    typeText: (next) => {
      setText(next)
      cancelPending()
      pending.current = setTimeout(() => {
        pending.current = null
        applyQuery({ ...query, text: next })
      }, FILTER_DEBOUNCE_MS)
    },
    setQuery: (next) => {
      cancelPending()
      setText(next.text)
      applyQuery(next)
    },
  }
}

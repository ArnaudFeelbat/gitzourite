import { createContext, useContext, type RefObject } from "react"

/**
 * The history's filter field, so the palette can put the caret in it. The
 * provider is in components/history-provider.tsx.
 */
export const FilterFieldContext =
  createContext<RefObject<HTMLInputElement | null> | null>(null)

export function useFilterField(): RefObject<HTMLInputElement | null> {
  const field = useContext(FilterFieldContext)
  if (field === null) {
    throw new Error("useFilterField must be used inside <HistoryProvider>")
  }
  return field
}

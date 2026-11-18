import { useRef, type ReactNode } from "react"

import { FilterFieldContext } from "../hooks/use-filter-focus"

/** What the history's screen and palette entries share: the filter field. */
export function HistoryProvider({
  children,
}: {
  readonly children: ReactNode
}) {
  const filterField = useRef<HTMLInputElement>(null)
  return <FilterFieldContext value={filterField}>{children}</FilterFieldContext>
}

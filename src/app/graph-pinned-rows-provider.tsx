import type { ReactNode } from "react"

import { GraphPinnedRowsContext } from "@/shared/ui/hooks/use-graph-pinned-rows"

import { GITZOURITE_MODULES } from "./modules"

/**
 * Every module's rows pinned above the graph, in the registry's order. The
 * registry is a fixed list, so each module's hook runs on every render in
 * the same order, as the rules of hooks require.
 */
export function GraphPinnedRowsProvider({
  children,
}: {
  readonly children: ReactNode
}) {
  const rows = GITZOURITE_MODULES.flatMap((module) =>
    module.useGraphPinnedRows === undefined ? [] : module.useGraphPinnedRows()
  )
  return (
    <GraphPinnedRowsContext value={rows}>{children}</GraphPinnedRowsContext>
  )
}

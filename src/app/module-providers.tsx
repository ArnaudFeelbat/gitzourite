import type { ReactNode } from "react"

import { GITZOURITE_MODULES } from "./modules"

/** Every module's provider around the shell, in the registry's order. */
export function ModuleProviders({
  children,
}: {
  readonly children: ReactNode
}) {
  return GITZOURITE_MODULES.reduceRight<ReactNode>(
    (inner, { Provider }) =>
      Provider === undefined ? inner : <Provider>{inner}</Provider>,
    children
  )
}

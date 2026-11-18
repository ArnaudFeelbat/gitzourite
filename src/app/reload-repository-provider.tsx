import type { ReactNode } from "react"

import { ReloadRepositoryContext } from "@/shared/ui/hooks/use-reload-repository"

import { useModuleRefresh } from "./use-module-refresh"

/** Gives every module the toolbar's Refresh, to run after its operations. */
export function ReloadRepositoryProvider({
  children,
}: {
  readonly children: ReactNode
}) {
  return (
    <ReloadRepositoryContext value={useModuleRefresh()}>
      {children}
    </ReloadRepositoryContext>
  )
}

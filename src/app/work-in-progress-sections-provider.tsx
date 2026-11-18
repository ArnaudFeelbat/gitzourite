import type { ReactNode } from "react"

import { WorkInProgressSectionsContext } from "@/shared/ui/hooks/use-work-in-progress-sections"

import { GITZOURITE_MODULES } from "./modules"

// The registry is a fixed list: its sections never change.
const SECTIONS = GITZOURITE_MODULES.flatMap(({ WorkInProgressSection }) =>
  WorkInProgressSection === undefined ? [] : [WorkInProgressSection]
)

/** Every module's section of the work in progress, in the registry's order. */
export function WorkInProgressSectionsProvider({
  children,
}: {
  readonly children: ReactNode
}) {
  return (
    <WorkInProgressSectionsContext value={SECTIONS}>
      {children}
    </WorkInProgressSectionsContext>
  )
}

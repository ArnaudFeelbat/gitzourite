import { createContext, useContext, type ComponentType } from "react"

const NO_SECTIONS: readonly ComponentType[] = []

/**
 * Every module's section of the work in progress's panel. The app provides
 * them from the modules' `WorkInProgressSection`: shared/ cannot list the
 * modules, and the working copy may not import the modules that add one.
 */
export const WorkInProgressSectionsContext =
  createContext<readonly ComponentType[]>(NO_SECTIONS)

/**
 * The sections the work in progress's panel shows above its own lists,
 * in the registry's order; none outside the app.
 */
export function useWorkInProgressSections(): readonly ComponentType[] {
  return useContext(WorkInProgressSectionsContext)
}

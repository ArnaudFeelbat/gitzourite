import { createContext, useContext } from "react"

/**
 * Reads the repository shown again in every module that shows part of it.
 * The app provides it from every module's Refresh: shared/ cannot list the
 * modules, and a module may not import the app.
 */
export const ReloadRepositoryContext = createContext<
  (() => Promise<void>) | null
>(null)

/**
 * After an operation that changed the repository (a checkout, a new branch,
 * a push), what brings every module's view of it up to date: the graph, the
 * toolbar's HEAD, the branches.
 */
export function useReloadRepository(): () => Promise<void> {
  const reload = useContext(ReloadRepositoryContext)
  if (reload === null) {
    throw new Error(
      "useReloadRepository must be used inside <ReloadRepositoryProvider>"
    )
  }
  return reload
}

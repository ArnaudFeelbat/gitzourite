import { createContext, useContext } from "react"

/**
 * Opens the clone dialog. Shared through a context because the toolbar's
 * menu, the empty state and the palette all open the one dialog; the
 * provider is in components/repository-dialogs.tsx.
 */
export const StartCloneContext = createContext<(() => void) | null>(null)

export function useStartClone(): () => void {
  const startClone = useContext(StartCloneContext)
  if (startClone === null) {
    throw new Error("useStartClone must be used inside <RepositoryDialogs>")
  }
  return startClone
}

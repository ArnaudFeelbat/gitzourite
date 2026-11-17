import { useState, type ReactNode } from "react"

import { StartCloneContext } from "../hooks/use-start-clone"
import { CloneDialog } from "./clone-dialog"

/** The module's dialogs, which its toolbar controls, screens and palette open. */
export function RepositoryDialogs({
  children,
}: {
  readonly children: ReactNode
}) {
  const [cloneOpen, setCloneOpen] = useState(false)
  return (
    <StartCloneContext
      value={() => {
        setCloneOpen(true)
      }}
    >
      {children}
      <CloneDialog open={cloneOpen} onOpenChange={setCloneOpen} />
    </StartCloneContext>
  )
}

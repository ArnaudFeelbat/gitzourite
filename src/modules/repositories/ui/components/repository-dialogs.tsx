import { useState, type ReactNode } from "react"

import { StartCloneContext } from "../hooks/use-start-clone"
import {
  StartCreateWorktreeContext,
  type CreateWorktreeRequest,
} from "../hooks/use-start-create-worktree"
import { CloneDialog } from "./clone-dialog"
import { CreateWorktreeDialog } from "./create-worktree-dialog"

/** The module's dialogs, which its toolbar controls, screens and menus open. */
export function RepositoryDialogs({
  children,
}: {
  readonly children: ReactNode
}) {
  const [cloneOpen, setCloneOpen] = useState(false)
  const [worktree, setWorktree] = useState<{
    readonly open: boolean
    // Kept once the dialog closes, so its text stays while it animates out.
    readonly request: CreateWorktreeRequest | null
  }>({ open: false, request: null })
  return (
    <StartCloneContext
      value={() => {
        setCloneOpen(true)
      }}
    >
      <StartCreateWorktreeContext
        value={(request) => {
          setWorktree({ open: true, request })
        }}
      >
        {children}
        <CloneDialog open={cloneOpen} onOpenChange={setCloneOpen} />
        <CreateWorktreeDialog
          open={worktree.open}
          request={worktree.request}
          onClose={() => {
            setWorktree((current) => ({ ...current, open: false }))
          }}
        />
      </StartCreateWorktreeContext>
    </StartCloneContext>
  )
}

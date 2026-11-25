import { useState, type ReactNode } from "react"

import { StartCloneContext } from "../hooks/use-start-clone"
import {
  StartCreateWorktreeContext,
  type CreateWorktreeRequest,
} from "../hooks/use-start-create-worktree"
import {
  StartRemoveWorktreeContext,
  type RemoveWorktreeRequest,
} from "../hooks/use-start-remove-worktree"
import { CloneDialog } from "./clone-dialog"
import { CreateWorktreeDialog } from "./create-worktree-dialog"
import {
  RemoveWorktreeDialogs,
  type RemoveWorktreeStep,
} from "./remove-worktree-dialogs"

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
  const [removal, setRemoval] = useState<{
    readonly step: RemoveWorktreeStep
    // Kept once the dialogs close, so their text stays while they animate out.
    readonly request: RemoveWorktreeRequest | null
  }>({ step: { kind: "closed" }, request: null })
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
        <StartRemoveWorktreeContext
          value={(request) => {
            setRemoval({
              step: { kind: request.force ? "force" : "confirm" },
              request,
            })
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
          <RemoveWorktreeDialogs
            step={removal.step}
            request={removal.request}
            onStep={(step) => {
              setRemoval((current) => ({ ...current, step }))
            }}
          />
        </StartRemoveWorktreeContext>
      </StartCreateWorktreeContext>
    </StartCloneContext>
  )
}

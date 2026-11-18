import { useId } from "react"

import {
  ContextMenuItem,
  ContextMenuSeparator,
} from "@/shared/ui/components/ui/context-menu"

import type { MenuAction } from "../lib/menu-action"

/**
 * Other modules' entries at the end of a context menu, after a separator
 * unless they are the whole menu; nothing when there are none. A disabled
 * entry shows why beneath its label, and a screen reader hears it as the
 * entry's description.
 */
export function ContextMenuActions({
  actions,
  separated = true,
}: {
  readonly actions: readonly MenuAction[]
  /** False when the menu has no entries of its own above them. */
  readonly separated?: boolean
}) {
  if (actions.length === 0) {
    return null
  }
  return (
    <>
      {separated && <ContextMenuSeparator />}
      {actions.map((action) => (
        <ContextMenuAction key={action.id} action={action} />
      ))}
    </>
  )
}

function ContextMenuAction({ action }: { readonly action: MenuAction }) {
  const reasonId = useId()
  const { label, icon: Icon, disabledReason, run } = action
  return (
    <ContextMenuItem
      disabled={disabledReason !== null}
      aria-label={label}
      aria-describedby={disabledReason === null ? undefined : reasonId}
      className="items-start"
      onClick={run}
    >
      <Icon className="mt-0.5" />
      <span className="flex min-w-0 flex-col">
        <span>{label}</span>
        {disabledReason !== null && (
          <span
            id={reasonId}
            className="max-w-72 text-xs whitespace-normal text-muted-foreground"
          >
            {disabledReason}
          </span>
        )}
      </span>
    </ContextMenuItem>
  )
}

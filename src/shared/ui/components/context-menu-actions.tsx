import { useId, type ReactNode } from "react"

import {
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
} from "@/shared/ui/components/ui/context-menu"
import { assertNever } from "@/shared/domain"

import type { MenuAction, MenuEntry, MenuSubmenu } from "../lib/menu-action"

/**
 * Other modules' entries at the end of a context menu, after a separator
 * unless they are the whole menu; nothing when there are none. A disabled
 * entry shows why beneath its label, and a screen reader hears it as the
 * entry's description. A submenu opens with the right arrow, Enter or a
 * hover, and closes with the left arrow or Escape.
 */
export function ContextMenuActions({
  actions,
  separated = true,
}: {
  readonly actions: readonly MenuEntry[]
  /** False when the menu has no entries of its own above them. */
  readonly separated?: boolean
}) {
  if (actions.length === 0) {
    return null
  }
  return (
    <>
      {separated && <ContextMenuSeparator />}
      {actions.map((entry) => {
        switch (entry.kind) {
          case "action":
            return <ContextMenuAction key={entry.id} action={entry} />
          case "submenu":
            return <ContextMenuSubmenu key={entry.id} submenu={entry} />
          default:
            return assertNever(entry)
        }
      })}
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
      <EntryText label={label} reason={disabledReason} reasonId={reasonId} />
    </ContextMenuItem>
  )
}

function ContextMenuSubmenu({ submenu }: { readonly submenu: MenuSubmenu }) {
  const reasonId = useId()
  const { label, icon: Icon, disabledReason, actions } = submenu
  const disabled = disabledReason !== null
  return (
    <ContextMenuSub disabled={disabled}>
      <ContextMenuSubTrigger
        disabled={disabled}
        aria-label={label}
        aria-describedby={disabled ? reasonId : undefined}
        className="items-start data-disabled:pointer-events-none data-disabled:opacity-50"
      >
        <Icon className="mt-0.5" />
        <EntryText label={label} reason={disabledReason} reasonId={reasonId} />
      </ContextMenuSubTrigger>
      <ContextMenuSubContent aria-label={label} className="min-w-52">
        {actions.map((action) => (
          <ContextMenuAction key={action.id} action={action} />
        ))}
      </ContextMenuSubContent>
    </ContextMenuSub>
  )
}

/** An entry's label, and beneath it why it is disabled, if it is. */
function EntryText({
  label,
  reason,
  reasonId,
}: {
  readonly label: string
  readonly reason: string | null
  readonly reasonId: string
}): ReactNode {
  return (
    <span className="flex min-w-0 flex-col">
      <span>{label}</span>
      {reason !== null && (
        <span
          id={reasonId}
          className="max-w-72 text-xs whitespace-normal text-muted-foreground"
        >
          {reason}
        </span>
      )}
    </span>
  )
}

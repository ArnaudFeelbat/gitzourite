import { Fragment, useId, type ReactNode } from "react"

import {
  ContextMenuGroup,
  ContextMenuItem,
  ContextMenuLabel,
  ContextMenuSeparator,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
} from "@/shared/ui/components/ui/context-menu"
import { assertNever } from "@/shared/domain"

import type {
  MenuAction,
  MenuEntry,
  MenuGroup,
  MenuSubmenu,
} from "../lib/menu-action"

/**
 * Other modules' entries at the end of a context menu, after a separator
 * unless they are the whole menu; nothing when there are none. A disabled
 * entry shows why beneath its label, and a screen reader hears it as the
 * entry's description. A submenu opens with the right arrow, Enter or a
 * hover, and closes with the left arrow or Escape. A group is set apart by
 * separators, under its heading if it has one.
 */
export function ContextMenuActions({
  actions,
  separated = true,
}: {
  readonly actions: readonly MenuEntry[]
  /** False when the menu has no entries of its own above them. */
  readonly separated?: boolean
}) {
  const shown = visibleEntries(actions)
  if (shown.length === 0) {
    return null
  }
  return (
    <>
      {separated && <ContextMenuSeparator />}
      <ContextMenuEntries entries={shown} />
    </>
  )
}

/** The entries worth showing: a group with nothing in it shows nothing. */
function visibleEntries(entries: readonly MenuEntry[]): readonly MenuEntry[] {
  return entries.filter(
    (entry) =>
      entry.kind !== "group" || visibleEntries(entry.entries).length > 0
  )
}

/** A list of entries, a separator on each side of every group within it. */
function ContextMenuEntries({
  entries,
}: {
  readonly entries: readonly MenuEntry[]
}) {
  const shown = visibleEntries(entries)
  return shown.map((entry, index) => {
    const previous = shown[index - 1]
    const separated =
      previous !== undefined &&
      (entry.kind === "group" || previous.kind === "group")
    return (
      <Fragment key={entry.id}>
        {separated && <ContextMenuSeparator />}
        <ContextMenuEntry entry={entry} />
      </Fragment>
    )
  })
}

function ContextMenuEntry({ entry }: { readonly entry: MenuEntry }) {
  switch (entry.kind) {
    case "action":
      return <ContextMenuAction action={entry} />
    case "submenu":
      return <ContextMenuSubmenu submenu={entry} />
    case "group":
      return <ContextMenuEntryGroup group={entry} />
    default:
      return assertNever(entry)
  }
}

function ContextMenuEntryGroup({ group }: { readonly group: MenuGroup }) {
  return (
    <ContextMenuGroup>
      {group.label !== null && (
        <ContextMenuLabel>{group.label}</ContextMenuLabel>
      )}
      <ContextMenuEntries entries={group.entries} />
    </ContextMenuGroup>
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
  const { label, icon: Icon, disabledReason, entries } = submenu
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
        <ContextMenuEntries entries={entries} />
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

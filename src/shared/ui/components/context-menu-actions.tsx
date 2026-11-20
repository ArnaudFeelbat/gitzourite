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
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/shared/ui/components/ui/tooltip"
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
 * entry shows why in a tooltip, and a screen reader hears it as the entry's
 * description. A submenu opens with the right arrow, Enter or a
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
    <ReasonTooltip reason={disabledReason}>
      <ContextMenuItem
        disabled={disabledReason !== null}
        aria-label={label}
        aria-describedby={disabledReason === null ? undefined : reasonId}
        onClick={run}
      >
        <Icon />
        <EntryText label={label} reason={disabledReason} reasonId={reasonId} />
      </ContextMenuItem>
    </ReasonTooltip>
  )
}

function ContextMenuSubmenu({ submenu }: { readonly submenu: MenuSubmenu }) {
  const reasonId = useId()
  const { label, icon: Icon, disabledReason, entries } = submenu
  const disabled = disabledReason !== null
  return (
    <ContextMenuSub disabled={disabled}>
      <ReasonTooltip reason={disabledReason}>
        <ContextMenuSubTrigger
          disabled={disabled}
          aria-label={label}
          aria-describedby={disabled ? reasonId : undefined}
          className="data-disabled:pointer-events-none data-disabled:opacity-50"
        >
          <Icon />
          <EntryText
            label={label}
            reason={disabledReason}
            reasonId={reasonId}
          />
        </ContextMenuSubTrigger>
      </ReasonTooltip>
      <ContextMenuSubContent aria-label={label} className="min-w-52">
        <ContextMenuEntries entries={entries} />
      </ContextMenuSubContent>
    </ContextMenuSub>
  )
}

/**
 * Why an entry is disabled, in a tooltip on hover. A disabled entry ignores
 * the pointer, so the tooltip hangs on a wrapper the pointer still reaches.
 */
function ReasonTooltip({
  reason,
  children,
}: {
  readonly reason: string | null
  readonly children: ReactNode
}): ReactNode {
  if (reason === null) {
    return children
  }
  return (
    <Tooltip>
      <TooltipTrigger render={<div />}>{children}</TooltipTrigger>
      <TooltipContent side="right">{reason}</TooltipContent>
    </Tooltip>
  )
}

/** An entry's label, and why it is disabled for a screen reader, if it is. */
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
    <span className="min-w-0">
      {label}
      {reason !== null && (
        <span id={reasonId} className="sr-only">
          {reason}
        </span>
      )}
    </span>
  )
}

import {
  ArrowDownIcon,
  ArrowUpIcon,
  CheckIcon,
  ChevronRightIcon,
  CloudIcon,
  CloudOffIcon,
  FolderIcon,
  GitBranchIcon,
  LaptopIcon,
  type LucideIcon,
} from "lucide-react"
import { useRef, useState, type KeyboardEvent, type ReactNode } from "react"
import { useTranslation } from "react-i18next"

import { assertNever } from "@/shared/domain"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/shared/ui/components/ui/tooltip"
import { cn } from "@/shared/ui/lib/utils"

import {
  remoteBranchLabel,
  type BranchList,
  type LocalBranch,
} from "../../domain/branch"
import { BranchMenu } from "./branch-menu"
import {
  parentRowOf,
  treeRows,
  type BranchRow,
  type ParentKind,
  type TreeRow,
} from "./branch-tree-rows"

const INDENT_PIXELS = 12

const PARENT_ICONS: Readonly<Record<ParentKind, LucideIcon>> = {
  "local-section": LaptopIcon,
  "remote-section": CloudIcon,
  remote: CloudIcon,
  folder: FolderIcon,
}

interface BranchTreeViewProps {
  readonly list: BranchList
  readonly filter: string
  /** Selects the branch's tip in the graph. */
  readonly onShowTip: (row: BranchRow) => void
  /** Checks the branch out: Enter or a double click. */
  readonly onCheckout: (row: BranchRow) => void
}

/** Whether the keys open the focused row's context menu, as on a PC. */
function opensMenu(event: KeyboardEvent): boolean {
  return event.key === "ContextMenu" || (event.key === "F10" && event.shiftKey)
}

/**
 * The branches as a tree the keyboard walks (WAI-ARIA tree view): arrows
 * move and open folders, Enter or a double click checks a branch out, and
 * Shift+F10 opens its menu, as a right click does.
 */
export function BranchTreeView({
  list,
  filter,
  onShowTip,
  onCheckout,
}: BranchTreeViewProps) {
  const { t } = useTranslation("branches")
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set())
  const [focusedId, setFocusedId] = useState<string | null>(null)
  const elements = useRef(new Map<string, HTMLElement>())

  const rows = treeRows(list, filter, collapsed, {
    local: t("section.local"),
    remote: t("section.remote"),
  })
  const focusedIndex = Math.max(
    0,
    rows.findIndex(({ id }) => id === focusedId)
  )

  const focusRow = (row: TreeRow | undefined) => {
    if (row !== undefined) {
      setFocusedId(row.id)
      elements.current.get(row.id)?.focus()
    }
  }
  const setExpanded = (id: string, expanded: boolean) => {
    setCollapsed((current) => {
      const next = new Set(current)
      if (expanded) {
        next.delete(id)
      } else {
        next.add(id)
      }
      return next
    })
  }
  const activate = (row: TreeRow) => {
    if (row.kind === "parent") {
      setExpanded(row.id, !row.expanded)
    } else {
      onCheckout(row)
    }
  }

  const onKeyDown = (event: KeyboardEvent<HTMLElement>, index: number) => {
    const row = rows[index]
    if (row === undefined) {
      return
    }
    if (opensMenu(event)) {
      event.preventDefault()
      openMenuOf(event.currentTarget)
      return
    }
    const parent = row.kind === "parent" ? row : null
    switch (event.key) {
      case "ArrowDown":
        focusRow(rows[index + 1])
        break
      case "ArrowUp":
        focusRow(rows[index - 1])
        break
      case "Home":
        focusRow(rows[0])
        break
      case "End":
        focusRow(rows.at(-1))
        break
      case "ArrowRight":
        if (parent !== null && !parent.expanded) {
          setExpanded(parent.id, true)
        } else if (parent !== null) {
          focusRow(rows[index + 1])
        }
        break
      case "ArrowLeft":
        if (parent?.expanded === true) {
          setExpanded(parent.id, false)
        } else {
          focusRow(parentRowOf(rows, index) ?? undefined)
        }
        break
      case "Enter":
        activate(row)
        break
      default:
        return
    }
    event.preventDefault()
  }

  if (rows.length === 0) {
    return <p className="px-3 text-muted-foreground">{t("section.noMatch")}</p>
  }
  return (
    <div
      role="tree"
      aria-label={t("section.label")}
      className="flex flex-col px-1"
    >
      {rows.map((row, index) => {
        const rowProps = {
          role: "treeitem",
          "aria-level": row.level,
          "aria-selected": index === focusedIndex,
          tabIndex: index === focusedIndex ? 0 : -1,
          ref: (element: HTMLElement | null) => {
            if (element === null) {
              elements.current.delete(row.id)
            } else {
              elements.current.set(row.id, element)
            }
          },
          onFocus: () => {
            setFocusedId(row.id)
          },
          onKeyDown: (event: KeyboardEvent<HTMLElement>) => {
            onKeyDown(event, index)
          },
          style: { paddingLeft: row.level * INDENT_PIXELS },
          className: cn(
            "flex h-7 min-w-0 cursor-default items-center gap-1.5 rounded-md pr-2 outline-none select-none hover:bg-sidebar-accent focus-visible:ring-2 focus-visible:ring-ring/50",
            index === focusedIndex && "bg-sidebar-accent/60"
          ),
        } as const
        if (row.kind === "parent") {
          const Icon = PARENT_ICONS[row.parent]
          return (
            <div
              key={row.id}
              {...rowProps}
              aria-expanded={row.expanded}
              onClick={() => {
                setExpanded(row.id, !row.expanded)
              }}
            >
              <ChevronRightIcon
                aria-hidden
                className={cn(
                  "size-3.5 shrink-0 text-muted-foreground transition-transform",
                  row.expanded && "rotate-90"
                )}
              />
              <Icon
                aria-hidden
                className="size-3.5 shrink-0 text-muted-foreground"
              />
              <span
                className={cn(
                  "truncate",
                  row.level === 1 &&
                    "text-xs font-medium tracking-wide text-muted-foreground uppercase"
                )}
              >
                {row.label}
              </span>
            </div>
          )
        }
        return (
          <BranchMenu
            key={row.id}
            row={row}
            {...rowProps}
            aria-label={rowLabel(row, t)}
            aria-current={
              row.kind === "local" && row.branch.isHead ? true : undefined
            }
            onClick={() => {
              onShowTip(row)
            }}
            onDoubleClick={() => {
              onCheckout(row)
            }}
          >
            <BranchRowContent row={row} />
          </BranchMenu>
        )
      })}
    </div>
  )
}

/** Opens a row's context menu from the keyboard, where a right click would. */
function openMenuOf(element: HTMLElement): void {
  const box = element.getBoundingClientRect()
  element.dispatchEvent(
    new MouseEvent("contextmenu", {
      bubbles: true,
      cancelable: true,
      clientX: box.left + INDENT_PIXELS,
      clientY: box.bottom,
    })
  )
}

type Translate = ReturnType<typeof useTranslation<"branches">>["t"]

/** The full name and how the branch stands, for a screen reader. */
function rowLabel(row: BranchRow, t: Translate): string {
  if (row.kind === "remote") {
    return remoteBranchLabel(row.branch)
  }
  return [row.branch.name, ...localStatus(row.branch, t)].join(", ")
}

function localStatus(branch: LocalBranch, t: Translate): readonly string[] {
  const status: string[] = []
  if (branch.isHead) {
    status.push(t("status.current"))
  }
  const state = branch.upstream?.state
  switch (state?.kind) {
    case undefined:
      break
    case "gone":
      status.push(t("status.gone"))
      break
    case "tracking":
      if (state.ahead > 0) {
        status.push(t("status.ahead", { count: state.ahead }))
      }
      if (state.behind > 0) {
        status.push(t("status.behind", { count: state.behind }))
      }
      break
    default:
      return assertNever(state)
  }
  return status
}

function BranchRowContent({ row }: { readonly row: BranchRow }): ReactNode {
  const { t } = useTranslation("branches")
  const fullName =
    row.kind === "local" ? row.branch.name : remoteBranchLabel(row.branch)
  const current = row.kind === "local" && row.branch.isHead
  const Icon = current ? CheckIcon : GitBranchIcon
  const state = row.kind === "local" ? row.branch.upstream?.state : undefined
  return (
    <>
      <Icon
        aria-hidden
        className={cn(
          "size-3.5 shrink-0",
          current ? "text-primary" : "text-muted-foreground"
        )}
      />
      <Tooltip>
        <TooltipTrigger
          render={
            <span
              className={cn(
                "min-w-0 flex-1 truncate",
                current && "font-semibold"
              )}
            />
          }
        >
          {row.label}
        </TooltipTrigger>
        <TooltipContent>{fullName}</TooltipContent>
      </Tooltip>
      {state?.kind === "tracking" && state.ahead > 0 && (
        <span
          aria-hidden
          className="flex items-center text-xs text-muted-foreground tabular-nums"
        >
          <ArrowUpIcon className="size-3" />
          {state.ahead}
        </span>
      )}
      {state?.kind === "tracking" && state.behind > 0 && (
        <span
          aria-hidden
          className="flex items-center text-xs text-muted-foreground tabular-nums"
        >
          <ArrowDownIcon className="size-3" />
          {state.behind}
        </span>
      )}
      {state?.kind === "gone" && (
        <Tooltip>
          <TooltipTrigger render={<span aria-hidden className="flex" />}>
            <CloudOffIcon className="size-3.5 shrink-0 text-muted-foreground" />
          </TooltipTrigger>
          <TooltipContent>{t("status.gone")}</TooltipContent>
        </Tooltip>
      )}
    </>
  )
}

import { ArchiveIcon } from "lucide-react"
import { useRef, useState, type KeyboardEvent } from "react"
import { useTranslation } from "react-i18next"

import type { CommitSha } from "@/modules/history"
import type { RepositoryPath } from "@/modules/repositories"
import { TruncatedText } from "@/shared/ui/components/truncated-text"
import { cn } from "@/shared/ui/lib/utils"

import { stashPlace, type Stash } from "../../domain/stash"
import { StashMenu } from "./stash-menu"

/** Where a menu opened from the keyboard stands, left of the row's text. */
const MENU_INSET_PIXELS = 12

interface StashListProps {
  readonly repository: RepositoryPath
  readonly stashes: readonly Stash[]
  /** Selects the stash in the graph: a click or Enter. */
  readonly onShow: (stash: Stash) => void
}

/** Keys that move the focus along the list, and where to. */
function targetIndex(
  key: string,
  current: number,
  last: number
): number | null {
  switch (key) {
    case "ArrowDown":
      return Math.min(current + 1, last)
    case "ArrowUp":
      return Math.max(current - 1, 0)
    case "Home":
      return 0
    case "End":
      return last
    default:
      return null
  }
}

/** Whether the keys open the focused row's context menu, as on a PC. */
function opensMenu(event: KeyboardEvent): boolean {
  return event.key === "ContextMenu" || (event.key === "F10" && event.shiftKey)
}

/** Opens a row's context menu from the keyboard, where a right click would. */
function openMenuOf(element: HTMLElement): void {
  const box = element.getBoundingClientRect()
  element.dispatchEvent(
    new MouseEvent("contextmenu", {
      bubbles: true,
      cancelable: true,
      clientX: box.left + MENU_INSET_PIXELS,
      clientY: box.bottom,
    })
  )
}

/**
 * The stashes, newest first, one Tab stop for the whole list: the arrows,
 * Home and End move along it, Enter or a click selects the stash in the
 * graph, and Shift+F10 opens its menu, as a right click does. Each row
 * reads `stash@{n}` and the stash's message.
 */
export function StashList({ repository, stashes, onShow }: StashListProps) {
  const { t } = useTranslation("stashes")
  const [focused, setFocused] = useState<CommitSha | null>(null)
  const rows = useRef(new Map<CommitSha, HTMLElement>())
  const stop =
    stashes.find(({ sha }) => sha === focused)?.sha ?? stashes[0]?.sha ?? null

  const onKeyDown = (event: KeyboardEvent<HTMLElement>, index: number) => {
    const stash = stashes[index]
    if (stash === undefined) {
      return
    }
    if (opensMenu(event)) {
      event.preventDefault()
      openMenuOf(event.currentTarget)
      return
    }
    if (event.key === "Enter") {
      event.preventDefault()
      onShow(stash)
      return
    }
    const target = targetIndex(event.key, index, stashes.length - 1)
    const next = target === null ? undefined : stashes[target]
    if (next === undefined) {
      return
    }
    event.preventDefault()
    rows.current.get(next.sha)?.focus()
  }

  return (
    <div
      role="listbox"
      aria-label={t("section.list")}
      className="flex flex-col px-1"
    >
      {stashes.map((stash, index) => {
        const place = stashPlace(stash)
        return (
          <StashMenu
            key={stash.sha}
            request={{ repository, stash }}
            role="option"
            aria-selected={stash.sha === stop}
            aria-label={`${place} ${stash.message}`}
            tabIndex={stash.sha === stop ? 0 : -1}
            ref={(element: HTMLElement | null) => {
              if (element === null) {
                rows.current.delete(stash.sha)
              } else {
                rows.current.set(stash.sha, element)
              }
            }}
            onFocus={() => {
              setFocused(stash.sha)
            }}
            onKeyDown={(event: KeyboardEvent<HTMLElement>) => {
              onKeyDown(event, index)
            }}
            onClick={() => {
              onShow(stash)
            }}
            className={cn(
              "flex h-7 min-w-0 items-center gap-1.5 rounded-md pr-2 pl-3 outline-none hover:bg-sidebar-accent focus-visible:ring-2 focus-visible:ring-ring/50",
              stash.sha === stop && "bg-sidebar-accent/60"
            )}
          >
            <ArchiveIcon
              aria-hidden
              className="size-3.5 shrink-0 text-muted-foreground"
            />
            <span className="shrink-0 font-mono text-xs text-muted-foreground">
              {place}
            </span>
            <TruncatedText text={stash.message} className="flex-1" />
          </StashMenu>
        )
      })}
    </div>
  )
}

import { TagIcon } from "lucide-react"
import { useRef, useState, type KeyboardEvent } from "react"
import { useTranslation } from "react-i18next"

import type { RepositoryPath } from "@/modules/repositories"
import { TruncatedText } from "@/shared/ui/components/truncated-text"
import { cn } from "@/shared/ui/lib/utils"

import type { Tag, TagName } from "../../domain/tag"
import { TagMenu } from "./tag-menu"

/** Where a menu opened from the keyboard stands, left of the row's text. */
const MENU_INSET_PIXELS = 12

interface TagListProps {
  readonly repository: RepositoryPath
  readonly tags: readonly Tag[]
  /** Selects the tag's commit in the graph: a click or Enter. */
  readonly onShowTarget: (tag: Tag) => void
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
 * The local tags, one Tab stop for the whole list: the arrows, Home and End
 * move along it, Enter or a click selects the tag's commit in the graph,
 * and Shift+F10 opens its menu, as a right click does.
 */
export function TagList({ repository, tags, onShowTarget }: TagListProps) {
  const { t } = useTranslation("tags")
  const [focused, setFocused] = useState<TagName | null>(null)
  const rows = useRef(new Map<TagName, HTMLElement>())
  const stop =
    tags.find(({ name }) => name === focused)?.name ?? tags[0]?.name ?? null

  const onKeyDown = (event: KeyboardEvent<HTMLElement>, index: number) => {
    const tag = tags[index]
    if (tag === undefined) {
      return
    }
    if (opensMenu(event)) {
      event.preventDefault()
      openMenuOf(event.currentTarget)
      return
    }
    if (event.key === "Enter") {
      event.preventDefault()
      onShowTarget(tag)
      return
    }
    const target = targetIndex(event.key, index, tags.length - 1)
    const next = target === null ? undefined : tags[target]
    if (next === undefined) {
      return
    }
    event.preventDefault()
    rows.current.get(next.name)?.focus()
  }

  return (
    <div
      role="listbox"
      aria-label={t("section.list")}
      className="flex flex-col px-1"
    >
      {tags.map((tag, index) => (
        <TagMenu
          key={tag.name}
          repository={repository}
          name={tag.name}
          role="option"
          aria-selected={tag.name === stop}
          aria-label={tag.name}
          tabIndex={tag.name === stop ? 0 : -1}
          ref={(element: HTMLElement | null) => {
            if (element === null) {
              rows.current.delete(tag.name)
            } else {
              rows.current.set(tag.name, element)
            }
          }}
          onFocus={() => {
            setFocused(tag.name)
          }}
          onKeyDown={(event: KeyboardEvent<HTMLElement>) => {
            onKeyDown(event, index)
          }}
          onClick={() => {
            onShowTarget(tag)
          }}
          className={cn(
            "flex h-7 min-w-0 items-center gap-1.5 rounded-md pr-2 pl-3 outline-none hover:bg-sidebar-accent focus-visible:ring-2 focus-visible:ring-ring/50",
            tag.name === stop && "bg-sidebar-accent/60"
          )}
        >
          <TagIcon
            aria-hidden
            className="size-3.5 shrink-0 text-muted-foreground"
          />
          <TruncatedText text={tag.name} className="flex-1" />
        </TagMenu>
      ))}
    </div>
  )
}

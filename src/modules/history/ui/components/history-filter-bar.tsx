import { CloudIcon, SearchIcon, TagIcon, XIcon } from "lucide-react"
import { useEffect, useRef, type ReactNode } from "react"
import { useTranslation } from "react-i18next"

import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/shared/ui/components/ui/input-group"
import { Toggle } from "@/shared/ui/components/ui/toggle"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/shared/ui/components/ui/tooltip"

import type { HistoryQuery } from "../../domain/history-query"
import { useFilterField } from "../hooks/use-filter-focus"

/** How long typing must pause before the history is searched. */
const FILTER_DEBOUNCE_MS = 300

interface HistoryFilterBarProps {
  readonly query: HistoryQuery
  readonly onQueryChange: (query: HistoryQuery) => void
  /** What the field shows, ahead of the query while typing. */
  readonly text: string
  readonly onTextChange: (text: string) => void
}

/**
 * The text filter, searched once typing pauses, and the toggles for the
 * remote branches and the tags.
 */
export function HistoryFilterBar({
  query,
  onQueryChange,
  text,
  onTextChange: setText,
}: HistoryFilterBarProps) {
  const { t } = useTranslation("history")
  const field = useFilterField()
  const pending = useRef<ReturnType<typeof setTimeout> | null>(null)

  const cancelPending = () => {
    if (pending.current !== null) {
      clearTimeout(pending.current)
      pending.current = null
    }
  }
  // The debounce is a timer, outside React: it must not fire after the bar
  // is gone.
  useEffect(() => cancelPending, [])

  const changeText = (next: string) => {
    setText(next)
    cancelPending()
    pending.current = setTimeout(() => {
      pending.current = null
      onQueryChange({ ...query, text: next })
    }, FILTER_DEBOUNCE_MS)
  }
  const clearText = () => {
    setText("")
    cancelPending()
    onQueryChange({ ...query, text: "" })
    field.current?.focus()
  }

  return (
    <div className="@container flex shrink-0 items-center gap-2 border-b px-3 py-2">
      <InputGroup className="max-w-sm">
        <InputGroupAddon>
          <SearchIcon />
        </InputGroupAddon>
        <InputGroupInput
          ref={field}
          type="search"
          // The field has its own clear button; WebKit's would double it.
          className="[&::-webkit-search-cancel-button]:appearance-none"
          aria-label={t("filter.label")}
          placeholder={t("filter.placeholder")}
          autoComplete="off"
          spellCheck={false}
          value={text}
          onChange={(event) => {
            changeText(event.target.value)
          }}
          onKeyDown={(event) => {
            if (event.key === "Escape" && text !== "") {
              event.preventDefault()
              clearText()
            }
          }}
        />
        {text !== "" && (
          <InputGroupAddon align="inline-end">
            <InputGroupButton
              size="icon-xs"
              aria-label={t("filter.clear")}
              onClick={clearText}
            >
              <XIcon />
            </InputGroupButton>
          </InputGroupAddon>
        )}
      </InputGroup>
      <FilterToggle
        label={t("filter.remotes")}
        hint={t("filter.remotesHint")}
        pressed={query.remotes}
        onPressedChange={(remotes) => {
          onQueryChange({ ...query, remotes })
        }}
        icon={<CloudIcon />}
      />
      <FilterToggle
        label={t("filter.tags")}
        hint={t("filter.tagsHint")}
        pressed={query.tags}
        onPressedChange={(tags) => {
          onQueryChange({ ...query, tags })
        }}
        icon={<TagIcon />}
      />
    </div>
  )
}

interface FilterToggleProps {
  readonly label: string
  readonly hint: string
  readonly pressed: boolean
  readonly onPressedChange: (pressed: boolean) => void
  readonly icon: ReactNode
}

function FilterToggle({
  label,
  hint,
  pressed,
  onPressedChange,
  icon,
}: FilterToggleProps) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Toggle
            variant="outline"
            size="sm"
            aria-label={label}
            pressed={pressed}
            onPressedChange={onPressedChange}
          />
        }
      >
        {icon}
        {/* A narrow panel keeps the icon; the name stays its accessible one. */}
        <span className="hidden @lg:inline">{label}</span>
      </TooltipTrigger>
      <TooltipContent>{hint}</TooltipContent>
    </Tooltip>
  )
}

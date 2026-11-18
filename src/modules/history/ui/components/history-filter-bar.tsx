import { CloudIcon, SearchIcon, TagIcon, XIcon } from "lucide-react"
import type { ReactNode } from "react"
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

interface HistoryFilterBarProps {
  readonly query: HistoryQuery
  /** Changes the query at once, dropping a search waiting on typing. */
  readonly onQueryChange: (query: HistoryQuery) => void
  /** What the field shows, ahead of the query while typing. */
  readonly text: string
  /** Typing: the owner searches once it pauses. */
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
  onTextChange,
}: HistoryFilterBarProps) {
  const { t } = useTranslation("history")
  const field = useFilterField()

  const clearText = () => {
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
            onTextChange(event.target.value)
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

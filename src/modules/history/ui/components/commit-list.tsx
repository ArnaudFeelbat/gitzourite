import { useVirtualizer } from "@tanstack/react-virtual"
import {
  useEffect,
  useEffectEvent,
  useId,
  useRef,
  type KeyboardEvent,
} from "react"
import { useTranslation } from "react-i18next"

import { Button } from "@/shared/ui/components/ui/button"
import type { GraphPinnedRow } from "@/shared/ui/hooks/use-graph-pinned-rows"
import { Spinner } from "@/shared/ui/components/ui/spinner"
import { cn } from "@/shared/ui/lib/utils"

import {
  shortSha,
  type CommitSha,
  type CommitSummary,
} from "../../domain/commit"
import type { GraphLayout } from "../../domain/lane-layout"
import type { RefLabel } from "../../domain/refs"
import { useFormatDate } from "../hooks/use-format-date"
import { GraphCell, PinnedCell } from "./graph-cell"
import { ROW_HEIGHT } from "./graph-geometry"
import { RefBadges } from "./ref-badges"
import { TruncatedText } from "@/shared/ui/components/truncated-text"

/** Rows drawn beyond the visible ones, so a fast scroll shows no gap. */
const OVERSCAN = 12
/** How close to the last loaded row the next page is asked for. */
const PREFETCH_ROWS = 40

const NO_LABELS: readonly RefLabel[] = []
const NO_PINNED_ROWS: readonly GraphPinnedRow[] = []

/**
 * What identifies a row of the list, whichever kind it is. A pinned row's
 * key cannot be taken for a commit's, which is only hex digits.
 */
type RowKey = string

function pinnedKey(id: string): RowKey {
  return `pinned:${id}`
}

export interface NextPage {
  readonly exists: boolean
  readonly loading: boolean
  readonly failed: boolean
  readonly load: () => void
}

interface CommitListProps {
  readonly commits: readonly CommitSummary[]
  /** Null for a search's flat list. */
  readonly layout: GraphLayout | null
  readonly labels: ReadonlyMap<CommitSha, readonly RefLabel[]>
  readonly selected: CommitSha | null
  readonly onSelect: (sha: CommitSha) => void
  /** Take the focus on mount, as when coming back from a diff. */
  readonly autoFocus: boolean
  readonly nextPage: NextPage
  /** Rows other modules pin above the commits, as the work in progress. */
  readonly pinnedRows?: readonly GraphPinnedRow[]
  /** The pinned row selected, in place of a commit. */
  readonly selectedPinned?: string | null
  readonly onSelectPinned?: (id: string) => void
  /** The graph column of HEAD, where a pinned row's node sits. */
  readonly pinnedColumn?: number
}

/**
 * The commits as a single-selection list, one row per commit, below the
 * rows other modules pin above them, rendered only where the eye is. Arrow
 * keys, Home, End, Page Up and Page Down move the selection over both and
 * scroll it into view; nearing the last loaded row asks for the next page.
 */
export function CommitList({
  commits,
  layout,
  labels,
  selected,
  onSelect,
  autoFocus,
  nextPage,
  pinnedRows = NO_PINNED_ROWS,
  selectedPinned = null,
  onSelectPinned,
  pinnedColumn = 0,
}: CommitListProps) {
  const { t } = useTranslation("history")
  const formatDate = useFormatDate()
  const scroller = useRef<HTMLDivElement>(null)
  const idPrefix = useId()
  const pinnedCount = pinnedRows.length
  const rowCount = pinnedCount + commits.length
  const keyAt = (index: number): RowKey | null => {
    const pinned = pinnedRows[index]
    if (pinned !== undefined) {
      return pinnedKey(pinned.id)
    }
    return commits[index - pinnedCount]?.sha ?? null
  }
  const selectedKey: RowKey | null =
    selectedPinned === null ? selected : pinnedKey(selectedPinned)
  const selectedCommit = commits.findIndex(({ sha }) => sha === selected)
  const selectedIndex =
    selectedPinned !== null
      ? pinnedRows.findIndex(({ id }) => id === selectedPinned)
      : selectedCommit === -1
        ? -1
        : selectedCommit + pinnedCount
  // One more row while a next page exists: where it loads, or failed.
  const count = rowCount + (nextPage.exists ? 1 : 0)

  const loadNearing = (index: number) => {
    if (
      index >= rowCount - PREFETCH_ROWS &&
      nextPage.exists &&
      !nextPage.loading &&
      !nextPage.failed
    ) {
      nextPage.load()
    }
  }

  const virtualizer = useVirtualizer({
    count,
    getScrollElement: () => scroller.current,
    estimateSize: () => ROW_HEIGHT,
    overscan: OVERSCAN,
    // Back from a diff, the selection is where the list opens.
    initialOffset: () =>
      Math.max(
        0,
        selectedIndex * ROW_HEIGHT - (scroller.current?.clientHeight ?? 0) / 2
      ),
    onChange: (instance) => {
      const last = instance.getVirtualItems().at(-1)
      if (last !== undefined) {
        loadNearing(last.index)
      }
    },
  })
  const items = virtualizer.getVirtualItems()

  // Focus is a DOM matter: taken when the list mounts asking for it.
  useEffect(() => {
    if (autoFocus) {
      scroller.current?.focus()
    }
  }, [autoFocus])

  // The selection comes back through the address a render or more later,
  // one navigation at a time, so keys pressed faster than that (a held
  // arrow) would start from a stale row. While `selected` is still one of
  // the rows this burst went through, the last row asked for is where the
  // next move starts. Once the address has caught up, or the selection was
  // changed by someone else, `selected` is the truth again.
  const burst = useRef<{
    readonly through: ReadonlySet<RowKey | null>
    readonly last: RowKey
    readonly index: number
  } | null>(null)
  const inBurst = () =>
    burst.current !== null && burst.current.through.has(selectedKey)
  const ask = (index: number) => {
    const key = keyAt(index)
    if (key === null) {
      return
    }
    const through = inBurst()
      ? (burst.current?.through ?? new Set<RowKey | null>())
      : new Set<RowKey | null>([selectedKey])
    burst.current = { through: new Set(through).add(key), last: key, index }
    const pinned = pinnedRows[index]
    const commit = commits[index - pinnedCount]
    if (pinned !== undefined) {
      onSelectPinned?.(pinned.id)
    } else if (commit !== undefined) {
      onSelect(commit.sha)
    }
  }
  const currentIndex = () =>
    inBurst() ? (burst.current?.index ?? selectedIndex) : selectedIndex

  // The router commits navigations outside React's event handlers; the
  // burst ends when the address shows its last row.
  useEffect(() => {
    if (burst.current?.last === selectedKey) {
      burst.current = null
    }
  }, [selectedKey])

  // A selection made elsewhere, such as a branch picked in the sidebar, is
  // scrolled into view; the list's own moves scroll as they go, and while
  // a burst runs `selected` lags behind the row shown.
  // Only a change of selection scrolls: a new page keeps the scroll.
  const revealSelection = useEffectEvent(() => {
    if (selectedIndex !== -1 && !inBurst()) {
      virtualizer.scrollToIndex(selectedIndex, { align: "auto" })
    }
  })
  useEffect(() => {
    revealSelection()
  }, [selectedKey])

  const moveTo = (index: number) => {
    if (rowCount === 0) {
      return
    }
    const targetIndex = Math.min(Math.max(index, 0), rowCount - 1)
    ask(targetIndex)
    virtualizer.scrollToIndex(targetIndex, { align: "auto" })
    loadNearing(targetIndex)
  }

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const visibleRows = Math.max(
      1,
      Math.floor((scroller.current?.clientHeight ?? 0) / ROW_HEIGHT) - 1
    )
    const from = currentIndex()
    const moves: Readonly<Record<string, number>> = {
      ArrowDown: from + 1,
      ArrowUp: from === -1 ? 0 : from - 1,
      Home: 0,
      End: rowCount - 1,
      PageDown: from + visibleRows,
      PageUp: from - visibleRows,
    }
    const target = moves[event.key]
    if (target !== undefined) {
      event.preventDefault()
      moveTo(target)
    }
  }

  const optionId = (index: number) => `${idPrefix}-commit-${index}`
  const selectedRendered = items.some((item) => item.index === selectedIndex)

  return (
    <div
      ref={scroller}
      role="listbox"
      tabIndex={0}
      aria-label={t("graph.label")}
      aria-activedescendant={
        selectedRendered ? optionId(selectedIndex) : undefined
      }
      onKeyDown={onKeyDown}
      className="@container relative min-h-0 flex-1 overflow-auto outline-none focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:ring-inset"
    >
      <div style={{ height: virtualizer.getTotalSize() }} className="relative">
        {items.map((item) => {
          const pinned = pinnedRows[item.index]
          const commit = commits[item.index - pinnedCount]
          const style = {
            height: ROW_HEIGHT,
            transform: `translateY(${item.start}px)`,
          }
          const isSelected = item.index === selectedIndex
          if (pinned !== undefined) {
            return (
              <div
                key={pinnedKey(pinned.id)}
                id={optionId(item.index)}
                role="option"
                // Read as one phrase, not as the two pieces laid out apart.
                aria-label={`${pinned.title} ${pinned.summary}`}
                aria-selected={isSelected}
                aria-posinset={item.index + 1}
                aria-setsize={nextPage.exists ? -1 : rowCount}
                style={style}
                onClick={() => {
                  ask(item.index)
                  scroller.current?.focus()
                }}
                className={cn(
                  "absolute inset-x-0 top-0 flex cursor-default items-center gap-3 pr-3 pl-1 text-sm hover:bg-muted/60",
                  isSelected && "bg-primary/10 hover:bg-primary/15"
                )}
              >
                <PinnedCell
                  column={pinnedColumn}
                  columns={layout?.columns ?? 1}
                />
                <span className="flex min-w-0 flex-1 items-center gap-2 overflow-hidden">
                  <span className="shrink-0 font-mono text-muted-foreground">
                    {pinned.title}
                  </span>
                  <TruncatedText text={pinned.summary} />
                </span>
              </div>
            )
          }
          if (commit === undefined) {
            return (
              <div
                key="next-page"
                style={style}
                className="absolute inset-x-0 top-0 flex items-center gap-2 px-3 text-sm text-muted-foreground"
              >
                {nextPage.failed ? (
                  <>
                    <span>{t("graph.moreFailed")}</span>
                    <Button variant="link" size="sm" onClick={nextPage.load}>
                      {t("graph.retry")}
                    </Button>
                  </>
                ) : (
                  <span role="status" className="flex items-center gap-2">
                    <Spinner aria-hidden />
                    {t("graph.loadingMore")}
                  </span>
                )}
              </div>
            )
          }
          return (
            <div
              key={commit.sha}
              id={optionId(item.index)}
              role="option"
              aria-selected={isSelected}
              aria-posinset={item.index + 1}
              aria-setsize={nextPage.exists ? -1 : rowCount}
              style={style}
              onClick={() => {
                ask(item.index)
                scroller.current?.focus()
              }}
              className={cn(
                "absolute inset-x-0 top-0 flex cursor-default items-center gap-3 pr-3 pl-1 text-sm hover:bg-muted/60",
                isSelected && "bg-primary/10 hover:bg-primary/15"
              )}
            >
              <GraphCell
                row={layout?.rows[item.index - pinnedCount] ?? null}
                columns={layout?.columns ?? 1}
                isMerge={commit.parents.length > 1}
              />
              {/* Clipped, so long labels never run over the next column. */}
              <span className="flex min-w-0 flex-1 items-center gap-2 overflow-hidden">
                <RefBadges labels={labels.get(commit.sha) ?? NO_LABELS} />
                <TruncatedText text={commit.subject} />
              </span>
              <TruncatedText
                text={commit.author.name}
                className="hidden w-32 shrink-0 text-muted-foreground @2xl:block"
              />
              <time
                dateTime={commit.author.date.toISOString()}
                className="hidden w-36 shrink-0 truncate text-muted-foreground tabular-nums @lg:block"
              >
                {formatDate(commit.author.date)}
              </time>
              <span className="hidden w-16 shrink-0 font-mono text-xs text-muted-foreground @xl:block">
                {shortSha(commit.sha)}
              </span>
            </div>
          )
        })}
      </div>
    </div>
  )
}

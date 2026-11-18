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
import { GraphCell } from "./graph-cell"
import { ROW_HEIGHT } from "./graph-geometry"
import { RefBadges } from "./ref-badges"
import { TruncatedText } from "./truncated-text"

/** Rows drawn beyond the visible ones, so a fast scroll shows no gap. */
const OVERSCAN = 12
/** How close to the last loaded row the next page is asked for. */
const PREFETCH_ROWS = 40

const NO_LABELS: readonly RefLabel[] = []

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
}

/**
 * The commits as a single-selection list, one row per commit, rendered only
 * where the eye is. Arrow keys, Home, End, Page Up and Page Down move the
 * selection and scroll it into view; nearing the last loaded row asks for
 * the next page.
 */
export function CommitList({
  commits,
  layout,
  labels,
  selected,
  onSelect,
  autoFocus,
  nextPage,
}: CommitListProps) {
  const { t } = useTranslation("history")
  const formatDate = useFormatDate()
  const scroller = useRef<HTMLDivElement>(null)
  const idPrefix = useId()
  const selectedIndex = commits.findIndex(({ sha }) => sha === selected)
  // One more row while a next page exists: where it loads, or failed.
  const count = commits.length + (nextPage.exists ? 1 : 0)

  const loadNearing = (index: number) => {
    if (
      index >= commits.length - PREFETCH_ROWS &&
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
    readonly through: ReadonlySet<CommitSha | null>
    readonly last: CommitSha
    readonly index: number
  } | null>(null)
  const inBurst = () =>
    burst.current !== null && burst.current.through.has(selected)
  const ask = (sha: CommitSha, index: number) => {
    const through = inBurst()
      ? (burst.current?.through ?? new Set<CommitSha | null>())
      : new Set<CommitSha | null>([selected])
    burst.current = { through: new Set(through).add(sha), last: sha, index }
    onSelect(sha)
  }
  const currentIndex = () =>
    inBurst() ? (burst.current?.index ?? selectedIndex) : selectedIndex

  // The router commits navigations outside React's event handlers; the
  // burst ends when the address shows its last row.
  useEffect(() => {
    if (burst.current?.last === selected) {
      burst.current = null
    }
  }, [selected])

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
  }, [selected])

  const moveTo = (index: number) => {
    const target = commits[Math.min(Math.max(index, 0), commits.length - 1)]
    if (target === undefined) {
      return
    }
    const targetIndex = commits.indexOf(target)
    ask(target.sha, targetIndex)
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
      End: commits.length - 1,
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
          const commit = commits[item.index]
          const style = {
            height: ROW_HEIGHT,
            transform: `translateY(${item.start}px)`,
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
          const isSelected = item.index === selectedIndex
          return (
            <div
              key={commit.sha}
              id={optionId(item.index)}
              role="option"
              aria-selected={isSelected}
              aria-posinset={item.index + 1}
              aria-setsize={nextPage.exists ? -1 : commits.length}
              style={style}
              onClick={() => {
                ask(commit.sha, item.index)
                scroller.current?.focus()
              }}
              className={cn(
                "absolute inset-x-0 top-0 flex cursor-default items-center gap-3 pr-3 pl-1 text-sm hover:bg-muted/60",
                isSelected && "bg-primary/10 hover:bg-primary/15"
              )}
            >
              <GraphCell
                row={layout?.rows[item.index] ?? null}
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

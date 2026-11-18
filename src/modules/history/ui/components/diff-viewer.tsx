import { useVirtualizer } from "@tanstack/react-virtual"
import { FileWarningIcon, FileX2Icon, InfoIcon } from "lucide-react"
import { useMemo, useRef, type ReactNode } from "react"
import { useTranslation } from "react-i18next"

import { assertNever } from "@/shared/domain"
import { Alert, AlertDescription } from "@/shared/ui/components/ui/alert"
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/shared/ui/components/ui/empty"
import { cn } from "@/shared/ui/lib/utils"

import {
  diffRows,
  type DiffLine,
  type DiffRow,
  type FileDiff,
} from "../../domain/file-diff"

/** A diff row's height in pixels: one line of monospaced text. */
const DIFF_ROW_HEIGHT = 20
const OVERSCAN = 30

interface DiffViewerProps {
  readonly diff: FileDiff
  /** The file's path, which names the scrollable region. */
  readonly path: string
}

/**
 * A file's diff, unified: hunk headers, then each line with its old and new
 * numbers, added and deleted lines coloured. Rendered only where the eye
 * is, so a long diff stays fluid. A binary file, a change without lines and
 * a diff cut short each say so. Shared with the pull requests' files.
 */
export function DiffViewer({ diff, path }: DiffViewerProps) {
  const { t } = useTranslation("history")
  switch (diff.kind) {
    case "binary":
      return (
        <DiffNotice
          icon={<FileX2Icon />}
          title={t("diff.binaryTitle")}
          description={t("diff.binaryDescription")}
        />
      )
    case "text":
      return diff.hunks.length === 0 ? (
        <DiffNotice
          icon={<FileWarningIcon />}
          title={t("diff.emptyTitle")}
          description={t("diff.emptyDescription")}
        />
      ) : (
        <DiffLines diff={diff} path={path} />
      )
    default:
      return assertNever(diff)
  }
}

interface DiffNoticeProps {
  readonly icon: ReactNode
  readonly title: string
  readonly description: string
}

function DiffNotice({ icon, title, description }: DiffNoticeProps) {
  return (
    <Empty className="h-full">
      <EmptyHeader>
        <EmptyMedia variant="icon">{icon}</EmptyMedia>
        <EmptyTitle>
          <h2>{title}</h2>
        </EmptyTitle>
        <EmptyDescription>{description}</EmptyDescription>
      </EmptyHeader>
    </Empty>
  )
}

interface DiffLinesProps {
  readonly diff: Extract<FileDiff, { readonly kind: "text" }>
  readonly path: string
}

function DiffLines({ diff, path }: DiffLinesProps) {
  const { t, i18n } = useTranslation("history")
  const scroller = useRef<HTMLDivElement>(null)
  const rows = useMemo(() => diffRows(diff.hunks), [diff.hunks])
  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scroller.current,
    estimateSize: () => DIFF_ROW_HEIGHT,
    overscan: OVERSCAN,
  })
  const lineCount = rows.filter((row) => row.kind === "line").length

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {diff.truncated && (
        <Alert className="m-2 w-auto shrink-0">
          <InfoIcon />
          <AlertDescription>
            {t("diff.truncated", {
              count: lineCount,
              formattedCount: new Intl.NumberFormat(i18n.language).format(
                lineCount
              ),
            })}
          </AlertDescription>
        </Alert>
      )}
      <div
        ref={scroller}
        role="region"
        aria-label={t("diff.label", { path })}
        // Focusable, so the keyboard scrolls it.
        tabIndex={0}
        className="min-h-0 flex-1 overflow-auto font-mono text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:ring-inset"
      >
        <div
          style={{ height: virtualizer.getTotalSize() }}
          className="relative min-w-max"
        >
          {virtualizer.getVirtualItems().map((item) => {
            const row = rows[item.index]
            return row === undefined ? null : (
              <div
                key={item.index}
                style={{
                  height: DIFF_ROW_HEIGHT,
                  transform: `translateY(${item.start}px)`,
                }}
                className="absolute top-0 left-0 w-full min-w-max"
              >
                <DiffRowView row={row} />
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}

const MARKER = { context: " ", addition: "+", deletion: "-" } as const

function DiffRowView({ row }: { readonly row: DiffRow }) {
  if (row.kind === "hunk") {
    return (
      <div className="flex h-full items-center bg-muted px-3 whitespace-pre text-muted-foreground">
        {row.header}
      </div>
    )
  }
  return <DiffLineView line={row.line} />
}

function DiffLineView({ line }: { readonly line: DiffLine }) {
  const { t } = useTranslation("history")
  return (
    <div
      className={cn(
        "flex h-full items-center whitespace-pre",
        line.kind === "addition" && "bg-diff-addition",
        line.kind === "deletion" && "bg-diff-deletion"
      )}
    >
      <LineNumber
        number={line.oldNumber}
        label={(number) => t("diff.oldLine", { number })}
      />
      <LineNumber
        number={line.newNumber}
        label={(number) => t("diff.newLine", { number })}
      />
      <span
        aria-hidden
        className={cn(
          "w-5 shrink-0 text-center",
          line.kind === "addition" && "text-diff-addition-strong",
          line.kind === "deletion" && "text-diff-deletion-strong"
        )}
      >
        {MARKER[line.kind]}
      </span>
      {line.kind !== "context" && (
        <span className="sr-only">
          {line.kind === "addition" ? t("diff.addition") : t("diff.deletion")}
        </span>
      )}
      <span className="pr-4">{line.content}</span>
      {line.noNewline && (
        <span className="pr-4 font-sans text-muted-foreground italic">
          {t("diff.noNewline")}
        </span>
      )}
    </div>
  )
}

function LineNumber({
  number,
  label,
}: {
  readonly number: number | null
  readonly label: (number: number) => string
}) {
  return (
    <span className="w-12 shrink-0 pr-2 text-right text-muted-foreground tabular-nums select-none">
      {number !== null && (
        <>
          <span aria-hidden>{number}</span>
          <span className="sr-only">{label(number)}</span>
        </>
      )}
    </span>
  )
}

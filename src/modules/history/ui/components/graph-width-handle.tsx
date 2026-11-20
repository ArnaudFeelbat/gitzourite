import { useRef, type KeyboardEvent, type PointerEvent } from "react"
import { useTranslation } from "react-i18next"

import { cn } from "@/shared/ui/lib/utils"

import {
  AUTO_GRAPH_WIDTH,
  LANE_WIDTH,
  resizedGraph,
  widestGraph,
  type GraphWidth,
} from "../../domain/graph-width"
import { REF_COLUMN_WIDTH } from "./ref-column"

/**
 * What a row keeps right of the graph, in pixels: the gap and the padding
 * around the subject, and enough of the subject to read it.
 */
const TEXT_ROOM = 12 + 12 + 160

interface GraphWidthHandleProps {
  /** The graph column's width shown, in pixels. */
  readonly width: number
  readonly lanes: number
  /** The width shown while a drag runs; null once it ends. */
  readonly onDrag: (pixels: number | null) => void
  readonly onChange: (width: GraphWidth) => void
}

interface Drag {
  readonly fromX: number
  readonly fromWidth: number
  pixels: number
}

/**
 * The line right of the graph, over every row, that sets the graph's
 * width: dragged, or with the arrow keys, Home and End once focused. A
 * double click fits the graph to its lanes again. Left out while the
 * graph has a single lane to show.
 */
export function GraphWidthHandle({
  width,
  lanes,
  onDrag,
  onChange,
}: GraphWidthHandleProps) {
  const { t } = useTranslation("history")
  const overlay = useRef<HTMLDivElement>(null)
  const refColumn = useRef<HTMLSpanElement>(null)
  const drag = useRef<Drag | null>(null)
  const widest = widestGraph(lanes)
  if (widest <= LANE_WIDTH) {
    return null
  }

  /** How wide the graph may go before the subject gets too narrow. */
  const room = () =>
    (overlay.current?.clientWidth ?? 0) -
    (refColumn.current?.offsetWidth ?? 0) -
    TEXT_ROOM
  const resized = (pixels: number) => resizedGraph(pixels, lanes, room())

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) {
      return
    }
    event.preventDefault()
    event.currentTarget.setPointerCapture(event.pointerId)
    drag.current = { fromX: event.clientX, fromWidth: width, pixels: width }
  }
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const current = drag.current
    if (current === null) {
      return
    }
    const next = resized(current.fromWidth + event.clientX - current.fromX)
    if (next.kind === "set") {
      current.pixels = next.pixels
      onDrag(next.pixels)
    }
  }
  const endDrag = () => {
    const current = drag.current
    drag.current = null
    if (current === null) {
      return
    }
    onDrag(null)
    if (current.pixels !== current.fromWidth) {
      onChange({ kind: "set", pixels: current.pixels })
    }
  }

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const targets: Readonly<Record<string, number>> = {
      ArrowLeft: width - LANE_WIDTH,
      ArrowRight: width + LANE_WIDTH,
      Home: LANE_WIDTH,
      End: widest,
    }
    const target = targets[event.key]
    if (target !== undefined) {
      event.preventDefault()
      onChange(resized(target))
    }
  }

  return (
    <div ref={overlay} className="pointer-events-none absolute inset-0 flex">
      <span ref={refColumn} className={cn("shrink-0", REF_COLUMN_WIDTH)} />
      <span className="shrink-0" style={{ width }} />
      {/* In the rows' gap between the graph and the subject. */}
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label={t("graph.resize")}
        aria-valuenow={width}
        aria-valuemin={LANE_WIDTH}
        aria-valuemax={widest}
        tabIndex={0}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onLostPointerCapture={endDrag}
        onDoubleClick={() => {
          onChange(AUTO_GRAPH_WIDTH)
        }}
        onKeyDown={onKeyDown}
        className={cn(
          "group pointer-events-auto flex w-3 shrink-0 cursor-col-resize justify-center outline-none",
          "focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:ring-inset"
        )}
      >
        <span className="w-px bg-border transition-colors group-hover:bg-primary group-focus-visible:bg-primary group-active:bg-primary" />
      </div>
    </div>
  )
}

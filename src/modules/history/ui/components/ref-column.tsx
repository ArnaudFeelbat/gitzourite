import {
  CheckIcon,
  CloudIcon,
  GitCommitHorizontalIcon,
  LaptopIcon,
  TagIcon,
  TreePineIcon,
} from "lucide-react"
import { useTranslation } from "react-i18next"

import { assertNever } from "@/shared/domain"
import { cn } from "@/shared/ui/lib/utils"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/shared/ui/components/ui/tooltip"

import type { LaneTip } from "../../domain/lane-branch"
import type { RefTip } from "../../domain/refs"
import { SHOWN_WITH_ROW } from "./graph-geometry"

/**
 * The column's width. Every row keeps it, labelled or not, so the graph
 * stays in line.
 */
export const REF_COLUMN_WIDTH = "w-32 @2xl:w-44"

/** What a tip is, whole: the tooltip and what a screen reader says. */
function useTipDescriptions(): (tip: RefTip) => readonly string[] {
  const { t } = useTranslation("history")
  return (tip) => {
    switch (tip.kind) {
      case "branch": {
        const here = tip.isHead
          ? [t("refs.headBranch", { name: tip.name })]
          : tip.worktree !== undefined
            ? [
                t("refs.worktreeBranch", {
                  name: tip.name,
                  path: tip.worktree,
                }),
              ]
            : tip.local
              ? [t("refs.localBranch", { name: tip.name })]
              : []
        return [
          ...here,
          ...tip.remotes.map((name) => t("refs.remoteBranch", { name })),
        ]
      }
      case "detached-head":
        return [t("refs.detachedHead")]
      case "tag":
        return [t("refs.tag", { name: tip.name })]
      default:
        return assertNever(tip)
    }
  }
}

/** The tip's text and icons, as GitKraken draws them: a check for HEAD,
 * then the name, then a laptop where it is local (a tree where another
 * work tree checks it out) and a cloud where it is on a remote. */
function TipFace({ tip }: { readonly tip: RefTip }) {
  const { t } = useTranslation("history")
  switch (tip.kind) {
    case "branch":
      return (
        <>
          {tip.isHead && <CheckIcon className="shrink-0" />}
          <span className="truncate">{tip.name}</span>
          {tip.worktree !== undefined ? (
            <TreePineIcon className="shrink-0" />
          ) : (
            tip.local && <LaptopIcon className="shrink-0" />
          )}
          {tip.remotes.length > 0 && <CloudIcon className="shrink-0" />}
        </>
      )
    case "detached-head":
      return (
        <>
          <GitCommitHorizontalIcon className="shrink-0" />
          <span className="truncate">{t("refs.head")}</span>
        </>
      )
    case "tag":
      return (
        <>
          <TagIcon className="shrink-0" />
          <span className="truncate">{tip.name}</span>
        </>
      )
    default:
      return assertNever(tip)
  }
}

/** What the lane's branch says, in the tooltip and to a screen reader. */
function useLaneDescription(): (tip: LaneTip) => string {
  const { t } = useTranslation("history")
  return (tip) => {
    switch (tip.kind) {
      case "branch":
        return t("refs.laneBranch", { name: tip.name })
      case "detached-head":
        return t("refs.laneDetachedHead")
      default:
        return assertNever(tip)
    }
  }
}

/** The branch a commit's lane belongs to, given to an unlabelled commit. */
export interface LaneLabel {
  readonly tip: LaneTip
  /** Checks that branch out on double click; none when absent. */
  readonly onCheckout?: (() => void) | undefined
}

/**
 * The lane's branch on a commit with no label, as GitKraken shows it on
 * hover: a faded, dashed label with its line, seen only while the pointer
 * is over the row or the row is selected.
 */
function LaneLabelView({
  lane,
  colour,
}: {
  readonly lane: LaneLabel
  readonly colour: string
}) {
  const description = useLaneDescription()(lane.tip)
  return (
    <span className={cn("flex min-w-0 flex-1 items-center", SHOWN_WITH_ROW)}>
      <Tooltip>
        <TooltipTrigger
          render={
            <span
              style={{
                borderColor: colour,
                backgroundColor: `color-mix(in oklch, ${colour} 10%, transparent)`,
              }}
              className="flex h-5 min-w-0 items-center gap-1 rounded-sm border border-dashed px-1.5 text-xs opacity-50 [&_svg]:size-3"
            />
          }
          onDoubleClick={lane.onCheckout}
        >
          <span aria-hidden className="flex min-w-0 items-center gap-1">
            <TipFace tip={lane.tip} />
          </span>
          <span className="sr-only">{description}</span>
        </TooltipTrigger>
        <TooltipContent>{description}</TooltipContent>
      </Tooltip>
      <span
        aria-hidden
        style={{ borderColor: colour }}
        className="h-0 min-w-2 flex-1 border-t-2 border-dashed opacity-50"
      />
    </span>
  )
}

function isHead(tip: RefTip): boolean {
  return tip.kind === "detached-head" || (tip.kind === "branch" && tip.isHead)
}

interface RefColumnProps {
  readonly tips: readonly RefTip[]
  /** The commit's lane colour, which the label and its line take. */
  readonly colour: string
  /**
   * What double-clicking a label of `tip` does, checking its branch out;
   * none for a tip that cannot be.
   */
  readonly checkoutOf: (tip: RefTip) => (() => void) | undefined
  /** The lane's branch, shown with the row when the commit has no tip. */
  readonly lane?: LaneLabel | undefined
}

/**
 * A commit's branches and tags, left of the graph: the first tip, the rest
 * folded into "+N", and a line running to the commit's node. Double-clicking
 * the first tip checks its branch out, as in GitKraken. A commit with no
 * tip shows its lane's branch, faded, while its row is hovered or selected.
 */
export function RefColumn({ tips, colour, checkoutOf, lane }: RefColumnProps) {
  const { t } = useTranslation("history")
  const describe = useTipDescriptions()
  const [first, ...folded] = tips
  if (first === undefined) {
    return (
      <div
        className={cn(
          "flex h-full shrink-0 items-center pl-1",
          REF_COLUMN_WIDTH
        )}
      >
        {lane !== undefined && <LaneLabelView lane={lane} colour={colour} />}
      </div>
    )
  }
  const descriptions = describe(first)
  const foldedDescriptions = folded.flatMap(describe)
  // The branch checked out reads first; the others step back, as in
  // GitKraken.
  const current = isHead(first)
  return (
    <div
      className={cn("flex h-full shrink-0 items-center pl-1", REF_COLUMN_WIDTH)}
    >
      <Tooltip>
        <TooltipTrigger
          render={
            <span
              style={{
                borderColor: colour,
                backgroundColor: `color-mix(in oklch, ${colour} ${current ? "65%" : "20%"}, transparent)`,
              }}
              className={cn(
                "flex h-5 min-w-0 items-center gap-1 rounded-sm border px-1.5 text-xs [&_svg]:size-3",
                current ? "font-semibold" : "opacity-60"
              )}
            />
          }
          onDoubleClick={checkoutOf(first)}
        >
          <span aria-hidden className="flex min-w-0 items-center gap-1">
            <TipFace tip={first} />
          </span>
          {descriptions.map((description) => (
            <span key={description} className="sr-only">
              {description}
            </span>
          ))}
        </TooltipTrigger>
        <TooltipContent>
          <ul>
            {descriptions.map((description) => (
              <li key={description}>{description}</li>
            ))}
          </ul>
        </TooltipContent>
      </Tooltip>
      {folded.length > 0 && (
        <Tooltip>
          <TooltipTrigger
            render={
              <span
                style={{ borderColor: colour }}
                className={cn(
                  "ml-1 flex h-5 shrink-0 items-center rounded-sm border px-1 text-xs text-muted-foreground",
                  !current && "opacity-60"
                )}
              />
            }
          >
            <span aria-hidden>{t("refs.more", { count: folded.length })}</span>
            {foldedDescriptions.map((description) => (
              <span key={description} className="sr-only">
                {description}
              </span>
            ))}
          </TooltipTrigger>
          <TooltipContent>
            <ul>
              {foldedDescriptions.map((description) => (
                <li key={description}>{description}</li>
              ))}
            </ul>
          </TooltipContent>
        </Tooltip>
      )}
      {/* Runs on into the graph's cell, up to the node. */}
      <span
        aria-hidden
        style={{ backgroundColor: colour }}
        className="h-0.5 min-w-2 flex-1"
      />
    </div>
  )
}

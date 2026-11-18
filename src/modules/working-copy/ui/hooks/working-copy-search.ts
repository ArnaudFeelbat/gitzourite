import type { StagingArea } from "../../domain/working-copy-status"

/** Where the diff of a working-copy file shows, in place of the graph. */
export const CHANGES_PATH = "/changes"

/**
 * The open file in the address, beside the history's own parameters, so
 * going back to the graph finds the work in progress still selected.
 */
const PARAM = { change: "change", area: "area" } as const

/** A working-copy file whose diff shows, from the area it is listed in. */
export interface OpenChange {
  readonly path: string
  readonly area: StagingArea
}

export function openChangeFromSearch(
  search: URLSearchParams
): OpenChange | null {
  const path = search.get(PARAM.change)
  const area = search.get(PARAM.area)
  if (path === null || (area !== "staged" && area !== "unstaged")) {
    return null
  }
  return { path, area }
}

export function withOpenChange(
  search: URLSearchParams,
  change: OpenChange | null
): URLSearchParams {
  const next = new URLSearchParams(search)
  if (change === null) {
    next.delete(PARAM.change)
    next.delete(PARAM.area)
  } else {
    next.set(PARAM.change, change.path)
    next.set(PARAM.area, change.area)
  }
  return next
}

/** Where the diff of a stash's file shows, in place of the graph. */
export const STASH_PATH = "/stash"

/**
 * The open file in the address, beside the history's own parameters, so
 * going back to the graph finds the stash still selected.
 */
const PARAM = { file: "stashFile", oldPath: "stashFrom" } as const

/** A file of the stash selected, whose diff shows. */
export interface OpenStashFile {
  readonly path: string
  /** Where a renamed or copied file came from; null otherwise. */
  readonly oldPath: string | null
}

export function openStashFileFromSearch(
  search: URLSearchParams
): OpenStashFile | null {
  const path = search.get(PARAM.file)
  return path === null ? null : { path, oldPath: search.get(PARAM.oldPath) }
}

export function withOpenStashFile(
  search: URLSearchParams,
  file: OpenStashFile | null
): URLSearchParams {
  const next = new URLSearchParams(search)
  next.delete(PARAM.file)
  next.delete(PARAM.oldPath)
  if (file !== null) {
    next.set(PARAM.file, file.path)
    if (file.oldPath !== null) {
      next.set(PARAM.oldPath, file.oldPath)
    }
  }
  return next
}

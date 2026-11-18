import type { RepositoryPath } from "@/modules/repositories"

import { parseCommitSha, type CommitSha } from "../../domain/commit"
import type { HistoryQuery } from "../../domain/history-query"

/**
 * The history's state in the address, so it survives leaving the screen
 * and returning to it: the repository the selection belongs to, the
 * selected commit, and the filter.
 */
const PARAM = {
  repository: "repo",
  commit: "commit",
  text: "q",
  remotes: "remotes",
  tags: "tags",
  file: "file",
  oldPath: "from",
} as const

// Remote branches and tags show by default; only hiding them is written.
const HIDDEN = "0"

export function queryFromSearch(search: URLSearchParams): HistoryQuery {
  return {
    remotes: search.get(PARAM.remotes) !== HIDDEN,
    tags: search.get(PARAM.tags) !== HIDDEN,
    text: search.get(PARAM.text) ?? "",
  }
}

export function withQuery(
  search: URLSearchParams,
  query: HistoryQuery
): URLSearchParams {
  const next = new URLSearchParams(search)
  setOrDelete(next, PARAM.text, query.text === "" ? null : query.text)
  setOrDelete(next, PARAM.remotes, query.remotes ? null : HIDDEN)
  setOrDelete(next, PARAM.tags, query.tags ? null : HIDDEN)
  return next
}

/**
 * The selected commit, if it belongs to `repository`: a selection made in
 * another tab names a commit this repository may not have.
 */
export function selectionFromSearch(
  search: URLSearchParams,
  repository: RepositoryPath
): CommitSha | null {
  if (search.get(PARAM.repository) !== repository) {
    return null
  }
  return parseCommitSha(search.get(PARAM.commit) ?? "")
}

/** Selecting another commit closes the diff of the last one's file. */
export function withSelection(
  search: URLSearchParams,
  repository: RepositoryPath,
  sha: CommitSha | null
): URLSearchParams {
  const next = new URLSearchParams(search)
  if (next.get(PARAM.commit) !== sha) {
    next.delete(PARAM.file)
    next.delete(PARAM.oldPath)
  }
  setOrDelete(next, PARAM.repository, sha === null ? null : repository)
  setOrDelete(next, PARAM.commit, sha)
  return next
}

/** The changed file whose diff shows, of the selected commit. */
export interface OpenFile {
  readonly path: string
  readonly oldPath: string | null
}

/** The file whose diff shows, if a commit of `repository` is selected. */
export function fileFromSearch(
  search: URLSearchParams,
  repository: RepositoryPath
): OpenFile | null {
  const path = search.get(PARAM.file)
  if (path === null || selectionFromSearch(search, repository) === null) {
    return null
  }
  return { path, oldPath: search.get(PARAM.oldPath) }
}

export function withFile(
  search: URLSearchParams,
  file: OpenFile | null
): URLSearchParams {
  const next = new URLSearchParams(search)
  setOrDelete(next, PARAM.file, file?.path ?? null)
  setOrDelete(next, PARAM.oldPath, file?.oldPath ?? null)
  return next
}

function setOrDelete(
  search: URLSearchParams,
  name: string,
  value: string | null
): void {
  if (value === null) {
    search.delete(name)
  } else {
    search.set(name, value)
  }
}

import { fail, succeed, type Brand, type Result } from "@/shared/domain"

/** A URL git can clone from: https, ssh, or scp-like `user@host:path`. */
export type CloneUrl = Brand<string, "CloneUrl">

/** A name a new folder can take: one segment, not "." or "..". */
export type FolderName = Brand<string, "FolderName">

export type CloneUrlError = "empty" | "unsupported" | "no-repository-name"

export type FolderNameError = "empty" | "has-separator" | "reserved"

export interface CloneSource {
  readonly url: CloneUrl
  /** The folder git itself would clone into: the repository's name. */
  readonly folderName: FolderName
}

const URL_PROTOCOLS = new Set(["https:", "ssh:"])
// `git@github.com:owner/repo.git`: a user, a host, a colon, then a path.
// The user is required, so a local path such as `C:stuff` never matches.
const SCP_LIKE = /^[\w.-]+@[\w.-]+:(?<path>[^\s]+)$/
const GIT_SUFFIX = /\.git$/

/** What `text` clones from, and the folder name it suggests. */
export function parseCloneUrl(
  text: string
): Result<CloneSource, CloneUrlError> {
  const trimmed = text.trim()
  if (trimmed === "") {
    return fail("empty")
  }
  const path = repositoryPathIn(trimmed)
  if (path === null) {
    return fail("unsupported")
  }
  const lastSegment = path.split("/").filter(Boolean).at(-1) ?? ""
  const folderName = parseFolderName(lastSegment.replace(GIT_SUFFIX, ""))
  if (!folderName.ok) {
    return fail("no-repository-name")
  }
  return succeed({ url: trimmed as CloneUrl, folderName: folderName.value })
}

/** The path part of a supported URL, or null when it is not one. */
function repositoryPathIn(text: string): string | null {
  const scpLike = SCP_LIKE.exec(text)
  if (scpLike?.groups?.["path"] !== undefined) {
    return scpLike.groups["path"]
  }
  if (/\s/.test(text) || !URL.canParse(text)) {
    return null
  }
  const url = new URL(text)
  return URL_PROTOCOLS.has(url.protocol) && url.hostname !== ""
    ? url.pathname
    : null
}

export function parseFolderName(
  text: string
): Result<FolderName, FolderNameError> {
  const trimmed = text.trim()
  if (trimmed === "") {
    return fail("empty")
  }
  if (trimmed.includes("/") || trimmed.includes("\0")) {
    return fail("has-separator")
  }
  if (trimmed === "." || trimmed === "..") {
    return fail("reserved")
  }
  return succeed(trimmed as FolderName)
}

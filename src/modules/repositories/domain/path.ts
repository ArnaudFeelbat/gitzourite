import type { Brand } from "@/shared/domain"

/** An absolute folder path, as the system's folder picker returns it. */
export type FolderPath = Brand<string, "FolderPath">

/** The absolute root of a work tree. */
export type RepositoryPath = Brand<string, "RepositoryPath">

const SEPARATOR = "/"

/**
 * The absolute path `text` names, without trailing separators, or null when
 * it is not absolute. Only macOS is built (CLAUDE.md), so absolute means
 * starting at "/".
 */
function absolutePath(text: string): string | null {
  if (!text.startsWith(SEPARATOR) || text.includes("\0")) {
    return null
  }
  const trimmed = text.replace(/\/+$/, "")
  return trimmed === "" ? SEPARATOR : trimmed
}

export function parseFolderPath(text: string): FolderPath | null {
  // The brand is what this parser exists to give.
  return absolutePath(text) as FolderPath | null
}

export function parseRepositoryPath(text: string): RepositoryPath | null {
  return absolutePath(text) as RepositoryPath | null
}

/** The folder named `name` inside `parent`. */
export function childFolder(parent: FolderPath, name: string): FolderPath {
  const base = parent === SEPARATOR ? "" : parent
  return `${base}${SEPARATOR}${name}` as FolderPath
}

/** The last segment of a path: what Finder calls the folder. */
export function folderNameOf(path: FolderPath | RepositoryPath): string {
  return path.slice(path.lastIndexOf(SEPARATOR) + 1)
}

/** A repository's root is a folder: the same absolute path, rebranded. */
export function folderOfRepository(path: RepositoryPath): FolderPath {
  // Both brands hold the same rule, which `path` already passed.
  const absolute: string = path
  return absolute as FolderPath
}

/** The folder that holds `path`: where its siblings go. */
export function parentFolderOf(path: RepositoryPath): FolderPath {
  const cut = path.lastIndexOf(SEPARATOR)
  // Both brands hold the same rule; a parent of an absolute path is one.
  return (cut <= 0 ? SEPARATOR : path.slice(0, cut)) as FolderPath
}

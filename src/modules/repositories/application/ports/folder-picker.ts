import type { FolderPath } from "../../domain/path"

/**
 * What a folder is chosen for. Each purpose starts where its last choice
 * was: the next clone goes beside the previous one.
 */
export type FolderPurpose =
  "open-repository" | "clone-destination" | "worktree-destination"

export type FolderChoice =
  | { readonly kind: "chosen"; readonly folder: FolderPath }
  | { readonly kind: "cancelled" }

/** Asks the person for a folder. Fails by rejecting with a GatewayError. */
export interface FolderPicker {
  /** `title` is the sentence the picker shows, already translated. */
  choose(purpose: FolderPurpose, title: string): Promise<FolderChoice>
}

import { createContext, useContext } from "react"

import type { RepositoryPath } from "@/modules/repositories"

import type { DeleteTagRequest } from "../../domain/tag"

/** A deletion asked for, on the repository shown when it was. */
export interface TagDeletionRequest {
  readonly repository: RepositoryPath
  readonly deletion: DeleteTagRequest
}

/** What the sidebar's tags and the graph's menu share. */
export interface TagActions {
  /** Opens the confirmation of a deletion. */
  readonly askDelete: (request: TagDeletionRequest) => void
  /** A deletion runs: another cannot be asked for until it ends. */
  readonly deleting: boolean
}

/** Provided by components/tags-provider.tsx. */
export const TagActionsContext = createContext<TagActions | null>(null)

export function useTagActions(): TagActions {
  const actions = useContext(TagActionsContext)
  if (actions === null) {
    throw new Error("useTagActions must be used inside <TagsProvider>")
  }
  return actions
}

import { useTranslation } from "react-i18next"

import { useActiveRepository } from "@/modules/repositories"
import type { CommitMenuActions } from "@/shared/ui/hooks/use-commit-menu-actions"

import { commitTagEntries } from "../components/commit-tag-entries"
import { tagDeletionEntries } from "../components/tag-menu-entries"
import { useTagActions } from "./use-tag-actions"

/**
 * What the tags add to the menu of one commit selected in the graph: the
 * deletions of each tag the graph labels it with. Several commits
 * selected, or a commit with no tag: nothing.
 */
export function useTagsCommitMenuActions(): CommitMenuActions {
  const { t } = useTranslation("tags")
  const actions = useTagActions()
  const repository = useActiveRepository()

  return ({ commits }) => {
    const [commit] = commits
    if (repository === null || commits.length !== 1 || commit === undefined) {
      return []
    }
    const group = commitTagEntries(
      commit,
      (name) => tagDeletionEntries(repository.path, name, actions, t),
      t
    )
    return group === null ? [] : [group]
  }
}

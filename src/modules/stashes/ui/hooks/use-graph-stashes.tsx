import { useTranslation } from "react-i18next"

import { useActiveRepository } from "@/modules/repositories"
import type { GraphStashes } from "@/shared/ui/hooks/use-graph-stashes"

import { stashPlace } from "../../domain/stash"
import { StashDetailPanel } from "../components/stash-detail-panel"
import { stashMenuEntries } from "../components/stash-menu-entries"
import { useStashActions } from "./use-stash-actions"
import { useStashList } from "./use-stashes"

/**
 * The stashes the graph lists as rows: selected, the detail panel is the
 * stash's; right-clicked, its menu applies, pops or drops it. Only the
 * shown repository's stashes, once read.
 */
export function useStashesInGraph(): GraphStashes {
  const { t } = useTranslation("stashes")
  const repository = useActiveRepository()
  const list = useStashList(repository?.path ?? null).data
  const actions = useStashActions()
  return (path, sha) => {
    const stash = list?.find((each) => each.sha === sha)
    if (
      repository === null ||
      repository.path !== path ||
      stash === undefined
    ) {
      return null
    }
    const request = { repository: repository.path, stash }
    return {
      label: t("menu.label", { place: stashPlace(stash) }),
      detailPanel: (
        // Another stash starts from its own state.
        <StashDetailPanel
          key={stash.sha}
          repository={repository.path}
          stash={stash}
        />
      ),
      menuEntries: stashMenuEntries(request, actions, t),
    }
  }
}

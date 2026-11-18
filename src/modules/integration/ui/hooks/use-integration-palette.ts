import { ArrowDownToLineIcon, GitMergeIcon } from "lucide-react"
import { useTranslation } from "react-i18next"

import { useActiveRepository } from "@/modules/repositories"
import type { PaletteCommand, PaletteSection } from "@/shared/ui/module"

import { PULL_MODES } from "../../domain/pull"
import { pullCommandLabel } from "../components/pull-text"
import { useIntegrationActions } from "./use-integration-actions"
import { usePullCurrent } from "./use-pull-current"

/**
 * The palette's integration entries, while a repository with a commit is
 * open: pulling the branch checked out in each mode, when it can be, and
 * merging a branch, picked in the dialog.
 */
export function useIntegrationPalette(): PaletteSection {
  const { t } = useTranslation("integration")
  const repository = useActiveRepository()
  const actions = useIntegrationActions()
  const current = usePullCurrent()
  const heading = t("palette.heading")
  if (repository === null || repository.head.kind === "unborn") {
    return { heading, commands: [] }
  }
  const commands: PaletteCommand[] = []
  if (current.kind === "ready") {
    for (const mode of PULL_MODES) {
      commands.push({
        id: `integration:pull:${mode}`,
        label: pullCommandLabel(mode, t),
        icon: ArrowDownToLineIcon,
        run: () => {
          actions.pull(mode)
        },
      })
    }
  }
  commands.push({
    id: "integration:merge",
    label: t("palette.merge"),
    icon: GitMergeIcon,
    run: () => {
      actions.startMerge(null)
    },
  })
  return { heading, commands }
}

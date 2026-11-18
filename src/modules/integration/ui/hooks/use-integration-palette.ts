import { GitMergeIcon } from "lucide-react"
import { useTranslation } from "react-i18next"

import { useActiveRepository } from "@/modules/repositories"
import type { PaletteCommand, PaletteSection } from "@/shared/ui/module"

import { useIntegrationActions } from "./use-integration-actions"

/**
 * The palette's integration entries, while a repository with a commit is
 * open: merging a branch, picked in the dialog.
 */
export function useIntegrationPalette(): PaletteSection {
  const { t } = useTranslation("integration")
  const repository = useActiveRepository()
  const actions = useIntegrationActions()
  const heading = t("palette.heading")
  if (repository === null || repository.head.kind === "unborn") {
    return { heading, commands: [] }
  }
  const commands: PaletteCommand[] = [
    {
      id: "integration:merge",
      label: t("palette.merge"),
      icon: GitMergeIcon,
      run: () => {
        actions.startMerge(null)
      },
    },
  ]
  return { heading, commands }
}

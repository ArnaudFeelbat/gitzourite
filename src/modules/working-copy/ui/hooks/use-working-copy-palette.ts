import {
  GitCommitHorizontalIcon,
  ListPlusIcon,
  ListMinusIcon,
  PencilLineIcon,
  Trash2Icon,
} from "lucide-react"
import { useTranslation } from "react-i18next"

import { useSelectPinnedRow } from "@/modules/history"
import { useActiveRepository } from "@/modules/repositories"
import type { PaletteCommand, PaletteSection } from "@/shared/ui/module"

import { isClean } from "../../domain/working-copy-status"
import { useCommitActions } from "./use-commit-actions"
import { useStagingActions } from "./use-staging-actions"
import { WIP_ROW } from "./use-wip-row"
import { useWorkingCopyStatus } from "./use-working-copy"

/**
 * The palette's working-copy entries, while a repository is open: show the
 * work in progress, write the commit's message, stage or unstage
 * everything when there is something to move, and discard every change.
 */
export function useWorkingCopyPalette(): PaletteSection {
  const { t } = useTranslation("workingCopy")
  const repository = useActiveRepository()
  const status = useWorkingCopyStatus(repository?.path ?? null).data
  const staging = useStagingActions()
  const committing = useCommitActions()
  const selectPinned = useSelectPinnedRow()
  const heading = t("palette.heading")
  if (repository === null) {
    return { heading, commands: [] }
  }
  const showWip = () => {
    selectPinned(repository.path, WIP_ROW)
  }
  const commands: PaletteCommand[] = [
    {
      id: "working-copy:show",
      label: t("palette.show"),
      icon: GitCommitHorizontalIcon,
      run: showWip,
    },
    {
      id: "working-copy:commit",
      label: t("palette.commit"),
      icon: PencilLineIcon,
      run: () => {
        showWip()
        committing.focusSummary()
      },
    },
  ]
  if (status !== undefined && status.unstaged.length > 0) {
    commands.push({
      id: "working-copy:stage-all",
      label: t("palette.stageAll"),
      icon: ListPlusIcon,
      run: staging.stageAll,
    })
  }
  if (status !== undefined && status.staged.length > 0) {
    commands.push({
      id: "working-copy:unstage-all",
      label: t("palette.unstageAll"),
      icon: ListMinusIcon,
      run: staging.unstageAll,
    })
  }
  if (status !== undefined && !isClean(status)) {
    commands.push({
      id: "working-copy:discard-all",
      label: t("palette.discardAll"),
      icon: Trash2Icon,
      run: staging.requestDiscardAll,
    })
  }
  return { heading, commands }
}

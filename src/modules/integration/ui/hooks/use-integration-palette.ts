import {
  ArrowDownToLineIcon,
  CheckIcon,
  FileWarningIcon,
  GitMergeIcon,
  OctagonXIcon,
} from "lucide-react"
import type { TFunction } from "i18next"
import { useTranslation } from "react-i18next"

import { useActiveRepository } from "@/modules/repositories"
import type { PaletteCommand, PaletteSection } from "@/shared/ui/module"

import {
  canAbort,
  continueBlocker,
  type OperationStatus,
} from "../../domain/operation"
import { PULL_MODES } from "../../domain/pull"
import { operationName } from "../components/operation-text"
import { pullCommandLabel } from "../components/pull-text"
import {
  useIntegrationActions,
  type IntegrationActions,
} from "./use-integration-actions"
import { useOperationStatus } from "./use-integration"
import { usePullCurrent } from "./use-pull-current"

/**
 * The palette's integration entries, while a repository with a commit is
 * open: the operation stopped in progress, continued when nothing is left
 * unmerged, aborted after a confirmation, or its conflicts shown; pulling
 * the branch checked out in each mode, when it can be; and merging a
 * branch, picked in the dialog.
 */
export function useIntegrationPalette(): PaletteSection {
  const { t } = useTranslation("integration")
  const repository = useActiveRepository()
  const actions = useIntegrationActions()
  const current = usePullCurrent()
  const status = useOperationStatus(repository?.path ?? null).data
  const heading = t("palette.heading")
  if (repository === null || repository.head.kind === "unborn") {
    return { heading, commands: [] }
  }
  const commands: PaletteCommand[] =
    status === undefined ? [] : resolutionCommands(status, actions, t)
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

/** What applies now to the operation in progress, or to unmerged files. */
function resolutionCommands(
  status: OperationStatus,
  actions: IntegrationActions,
  t: TFunction<"integration">
): PaletteCommand[] {
  const commands: PaletteCommand[] = []
  if (status.kind === "in-progress") {
    const { operation } = status
    const name = operationName(operation)
    if (continueBlocker(status) === null && actions.resolving === null) {
      commands.push({
        id: "integration:continue",
        label: t("palette.continue", { operation: name }),
        icon: CheckIcon,
        run: () => {
          actions.continueOperation(operation)
        },
      })
    }
    if (canAbort(status) && actions.resolving === null) {
      commands.push({
        id: "integration:abort",
        label: t("palette.abort", { operation: name }),
        icon: OctagonXIcon,
        run: () => {
          actions.startAbort(operation)
        },
      })
    }
  }
  if (status.kind === "in-progress" || status.conflicts.length > 0) {
    commands.push({
      id: "integration:show-conflicts",
      label: t("palette.showConflicts"),
      icon: FileWarningIcon,
      run: actions.showConflicts,
    })
  }
  return commands
}

import { useTranslation } from "react-i18next"

import { useActiveRepository } from "@/modules/repositories"
import type { GraphPinnedRow } from "@/shared/ui/hooks/use-graph-pinned-rows"

import { changedFileCount } from "../../domain/working-copy-status"
import { StagingPanel } from "../components/staging-panel"
import { useWorkingCopyStatus } from "./use-working-copy"

/** What the address names the work in progress by, while it is selected. */
export const WIP_ROW = "wip"

/**
 * The work in progress, pinned above the graph while the working copy has
 * changes; selected, the detail panel is the staging area.
 */
export function useWipRow(): readonly GraphPinnedRow[] {
  const { t, i18n } = useTranslation("workingCopy")
  const repository = useActiveRepository()
  const status = useWorkingCopyStatus(repository?.path ?? null)
  if (repository === null) {
    return []
  }
  const count = status.data === undefined ? 0 : changedFileCount(status.data)
  return [
    {
      id: WIP_ROW,
      repository: repository.path,
      inGraph: count > 0,
      title: t("wip.title"),
      summary: t("wip.summary", {
        count,
        formattedCount: new Intl.NumberFormat(i18n.language).format(count),
      }),
      detailPanel: <StagingPanel />,
    },
  ]
}

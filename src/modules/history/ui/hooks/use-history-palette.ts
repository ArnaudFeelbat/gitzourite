import { RefreshCwIcon, SearchIcon } from "lucide-react"
import { useTranslation } from "react-i18next"

import { useActiveRepository } from "@/modules/repositories"
import type { PaletteSection } from "@/shared/ui/module"

import { useFilterField } from "./use-filter-focus"
import { useInvalidateHistory } from "./use-history"

/** The palette's history entries, while a repository is open. */
export function useHistoryPalette(): PaletteSection {
  const { t } = useTranslation("history")
  const repository = useActiveRepository()
  const invalidate = useInvalidateHistory()
  const filterField = useFilterField()

  return {
    heading: t("palette.heading"),
    commands:
      repository === null
        ? []
        : [
            {
              id: "history:refresh",
              label: t("palette.refresh"),
              icon: RefreshCwIcon,
              run: () => {
                void invalidate(repository.path)
              },
            },
            {
              id: "history:filter",
              label: t("palette.filter"),
              icon: SearchIcon,
              run: () => {
                // The palette gives focus back to where it was as it
                // closes; the field takes it once the dialog is gone.
                requestAnimationFrame(() => {
                  filterField.current?.focus()
                })
              },
            },
          ],
  }
}

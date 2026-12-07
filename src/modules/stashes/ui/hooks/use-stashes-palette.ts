import { ArchiveIcon, ArchiveRestoreIcon } from "lucide-react"
import { useTranslation } from "react-i18next"

import { useActiveRepository } from "@/modules/repositories"
import { useChangedFileCount } from "@/modules/working-copy"
import type { PaletteCommand, PaletteSection } from "@/shared/ui/module"

import { stashPlace } from "../../domain/stash"
import { useStashActions } from "./use-stash-actions"
import { useStashList } from "./use-stashes"

/**
 * The palette's stash entries, while a repository is open and no stash
 * operation runs: Stash when the working copy has changes, Pop when there
 * is a stash, as the toolbar's buttons.
 */
export function useStashesPalette(): PaletteSection {
  const { t } = useTranslation("stashes")
  const repository = useActiveRepository()
  const path = repository?.path ?? null
  const changes = useChangedFileCount(path)
  const newest = useStashList(path).data?.[0]
  const actions = useStashActions()
  const heading = t("palette.heading")
  if (path === null || actions.running !== null) {
    return { heading, commands: [] }
  }
  const commands: PaletteCommand[] = []
  if (changes !== null && changes > 0) {
    commands.push({
      id: "stashes:stash",
      label: t("palette.stash"),
      icon: ArchiveIcon,
      run: () => {
        actions.push(path)
      },
    })
  }
  if (newest !== undefined) {
    commands.push({
      id: "stashes:pop",
      label: t("palette.pop", { place: stashPlace(newest) }),
      icon: ArchiveRestoreIcon,
      run: () => {
        actions.pop({ repository: path, stash: newest })
      },
    })
  }
  return { heading, commands }
}

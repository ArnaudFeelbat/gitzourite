import {
  ArrowUpFromLineIcon,
  CloudDownloadIcon,
  GitBranchIcon,
  GitBranchPlusIcon,
} from "lucide-react"
import { useTranslation } from "react-i18next"

import { useActiveRepository } from "@/modules/repositories"
import type { PaletteCommand, PaletteSection } from "@/shared/ui/module"

import { headBranch, remoteBranchLabel } from "../../domain/branch"
import { headStart } from "../components/head-start"
import { useBranchActions } from "./use-branch-actions"
import { useBranchList } from "./use-branches"

/**
 * The palette's branch entries, while a repository is open: create a
 * branch at HEAD, fetch, push the current branch, and check out each other
 * branch, which the palette's search finds by name.
 */
export function useBranchesPalette(): PaletteSection {
  const { t } = useTranslation(["branches", "common"])
  const repository = useActiveRepository()
  const actions = useBranchActions()
  const list = useBranchList(repository?.path ?? null).data
  const heading = t("palette.heading")
  if (repository === null) {
    return { heading, commands: [] }
  }

  const start = headStart(repository.head, t)
  const current = list === undefined ? null : headBranch(list)
  const commands: PaletteCommand[] = []
  if (start !== null) {
    commands.push({
      id: "branches:create",
      label: t("palette.create"),
      icon: GitBranchPlusIcon,
      run: () => {
        actions.startCreate(start)
      },
    })
  }
  commands.push({
    id: "branches:fetch",
    label: t("palette.fetch"),
    icon: CloudDownloadIcon,
    run: actions.fetch,
  })
  if (current !== null) {
    commands.push({
      id: "branches:push",
      label: t("palette.push", { branch: current.name }),
      icon: ArrowUpFromLineIcon,
      run: () => {
        actions.push(current.name)
      },
    })
  }
  for (const branch of list?.local ?? []) {
    if (!branch.isHead) {
      commands.push({
        id: `branches:checkout:local:${branch.name}`,
        label: t("palette.checkout", { name: branch.name }),
        icon: GitBranchIcon,
        run: () => {
          actions.checkout({ kind: "local", name: branch.name })
        },
      })
    }
  }
  for (const branch of list?.remote ?? []) {
    const name = remoteBranchLabel(branch)
    commands.push({
      id: `branches:checkout:remote:${name}`,
      label: t("palette.checkout", { name }),
      icon: GitBranchIcon,
      run: () => {
        actions.checkout({
          kind: "remote",
          remote: branch.remote,
          name: branch.name,
        })
      },
    })
  }
  return { heading, commands }
}

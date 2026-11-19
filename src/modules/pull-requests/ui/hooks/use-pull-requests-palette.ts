import { GitPullRequestIcon, ListIcon, RefreshCwIcon } from "lucide-react"
import { useTranslation } from "react-i18next"

import { useActiveRepository } from "@/modules/repositories"
import type { PaletteCommand, PaletteSection } from "@/shared/ui/module"

import { focusListSection, useListSection } from "./use-list-focus"
import { useOpenPullRequest } from "./use-open-pull-request"
import { usePullRequestListing } from "./use-pull-request-listing"
import { useInvalidatePullRequests } from "./use-pull-requests"

/**
 * The palette's pull request entries, while a repository is open: go to
 * the sidebar's list, read it again, and open each open pull request, which
 * the palette's search finds by number or title.
 */
export function usePullRequestsPalette(): PaletteSection {
  const { t } = useTranslation("pullRequests")
  const repository = useActiveRepository()
  const { listing } = usePullRequestListing(repository?.path ?? null)
  const invalidate = useInvalidatePullRequests()
  const section = useListSection()
  const { openPullRequest } = useOpenPullRequest()
  const heading = t("palette.heading")
  if (repository === null) {
    return { heading, commands: [] }
  }

  const commands: PaletteCommand[] = [
    {
      id: "pull-requests:focus",
      label: t("palette.focus"),
      icon: ListIcon,
      run: () => {
        // The palette gives focus back to where it was as it closes; the
        // section takes it once the dialog is gone.
        requestAnimationFrame(() => {
          if (section.current !== null) {
            focusListSection(section.current)
          }
        })
      },
    },
    {
      id: "pull-requests:refresh",
      label: t("palette.refresh"),
      icon: RefreshCwIcon,
      run: () => {
        void invalidate(repository.path)
      },
    },
  ]
  if (listing.kind === "listed") {
    for (const { number, title } of listing.pullRequests) {
      commands.push({
        id: `pull-requests:open:${number}`,
        label: t("palette.open", { number, title }),
        icon: GitPullRequestIcon,
        run: () => {
          openPullRequest(repository.path, number)
        },
      })
    }
  }
  return { heading, commands }
}

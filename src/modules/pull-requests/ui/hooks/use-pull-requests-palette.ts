import {
  GitMergeIcon,
  GitPullRequestIcon,
  KeyRoundIcon,
  ListIcon,
  LogInIcon,
  RefreshCwIcon,
  Trash2Icon,
} from "lucide-react"
import { useTranslation } from "react-i18next"

import { useActiveRepository } from "@/modules/repositories"
import type { PaletteCommand, PaletteSection } from "@/shared/ui/module"

import { canMerge } from "../../domain/pull-request"
import { useAccountActions } from "./use-account-actions"
import { useGitHubAccountOf } from "./use-github-account"
import {
  focusListSection,
  useListExpansion,
  useListSection,
} from "./use-list-focus"
import { useMergeActions } from "./use-merge-actions"
import { useOpenPullRequest } from "./use-open-pull-request"
import { usePullRequestListing } from "./use-pull-request-listing"
import { usePullRequestShown } from "./use-pull-request-target"
import { useInvalidatePullRequests, usePullRequest } from "./use-pull-requests"

/**
 * The palette's pull request entries, while a repository is open: go to
 * the sidebar's list, read it again, and open each open pull request, which
 * the palette's search finds by number or title; and merge the pull
 * request shown, while GitHub would merge it. And the GitHub account's:
 * connect while there is no token or GitHub refuses `gh`'s, replace or
 * forget the token saved in the Keychain. `gh`'s login is never forgotten
 * from here: it is `gh`'s, ended in a terminal.
 */
export function usePullRequestsPalette(): PaletteSection {
  const { t } = useTranslation("pullRequests")
  const repository = useActiveRepository()
  const { listing } = usePullRequestListing(repository?.path ?? null)
  const invalidate = useInvalidatePullRequests()
  const section = useListSection()
  const { setExpanded } = useListExpansion()
  const { openPullRequest } = useOpenPullRequest()
  const shown = usePullRequestShown(repository)
  const target = shown.kind === "shown" ? shown.target : null
  const detail = usePullRequest(target).data
  const { startMerge, merging } = useMergeActions()
  const account = useGitHubAccountOf(repository?.path ?? null)
  const accountActions = useAccountActions()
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
        // A collapsed section opens, so the list is there to take focus.
        setExpanded(true)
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
  const refused =
    listing.kind === "failed" && listing.error.kind === "unauthorized"
  const throughKeychain =
    account?.kind === "signed-in" && account.source === "keychain"
  if (listing.kind === "signed-out" || (refused && !throughKeychain)) {
    commands.push({
      id: "pull-requests:connect",
      label: t("palette.connect"),
      icon: LogInIcon,
      run: () => {
        accountActions.connect(null)
      },
    })
  }
  if (throughKeychain) {
    commands.push(
      {
        id: "pull-requests:replace-token",
        label: t("palette.replaceToken"),
        icon: KeyRoundIcon,
        run: () => {
          accountActions.connect(null)
        },
      },
      {
        id: "pull-requests:forget-token",
        label: t("palette.forgetToken"),
        icon: Trash2Icon,
        run: () => {
          accountActions.forget(null)
        },
      }
    )
  }
  if (
    target !== null &&
    detail !== undefined &&
    detail.state === "open" &&
    canMerge(detail.mergeability) &&
    !merging
  ) {
    commands.push({
      id: "pull-requests:merge",
      label: t("palette.merge", { number: detail.number }),
      icon: GitMergeIcon,
      run: () => {
        startMerge({ target, pullRequest: detail }, null)
      },
    })
  }
  return { heading, commands }
}

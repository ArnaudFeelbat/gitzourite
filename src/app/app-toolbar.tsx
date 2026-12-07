import { RefreshCwIcon } from "lucide-react"
import { useMutation } from "@tanstack/react-query"
import { useTranslation } from "react-i18next"

import { useContainer } from "@/composition/container-context"
import { BranchToolbarActions, FetchToolbarAction } from "@/modules/branches"
import { PullToolbarAction } from "@/modules/integration"
import {
  HeadSelector,
  RepositorySelector,
  useActiveRepository,
} from "@/modules/repositories"
import { StashToolbarActions } from "@/modules/stashes"
import { Badge } from "@/shared/ui/components/ui/badge"
import { Button } from "@/shared/ui/components/ui/button"
import { Kbd } from "@/shared/ui/components/ui/kbd"
import { Separator } from "@/shared/ui/components/ui/separator"
import { Spinner } from "@/shared/ui/components/ui/spinner"
import { useReloadRepository } from "@/shared/ui/hooks/use-reload-repository"

interface AppToolbarProps {
  readonly onOpenPalette: () => void
}

export function AppToolbar({ onOpenPalette }: AppToolbarProps) {
  const { t } = useTranslation()
  const { dataSource } = useContainer()
  const repositoryOpen = useActiveRepository() !== null

  return (
    <header className="flex h-12 shrink-0 items-center gap-2 border-b px-3">
      <div
        role="toolbar"
        aria-label={t("toolbar.label")}
        // The repository and head selectors shrink so the actions and
        // the palette stay whole at the window's smallest width.
        className="flex min-w-0 items-center gap-1"
      >
        <RepositorySelector />
        <HeadSelector />
        <Separator orientation="vertical" className="mx-1 h-6" />
        {/* Pull from the integration; Push and Branch from the branches
            module; Stash and Pop from the stashes, in GitKraken's order;
            then Fetch. */}
        <PullToolbarAction />
        <BranchToolbarActions />
        <StashToolbarActions />
        <FetchToolbarAction />
        <RefreshButton repositoryOpen={repositoryOpen} />
      </div>
      <div className="ml-auto flex items-center gap-2">
        {dataSource === "mock" && (
          <Badge variant="secondary">{t("shell.mockData")}</Badge>
        )}
        <Button variant="outline" onClick={onOpenPalette}>
          {t("toolbar.commands")}
          {/* Only macOS is built (CLAUDE.md, Scope of V1). */}
          <Kbd>⌘K</Kbd>
        </Button>
      </div>
    </header>
  )
}

/**
 * Reads the repository shown again, in every module that shows part of it.
 * It cannot be sent twice: it waits while a refresh runs.
 */
function RefreshButton({
  repositoryOpen,
}: {
  readonly repositoryOpen: boolean
}) {
  const { t } = useTranslation()
  const refresh = useMutation({ mutationFn: useReloadRepository() })
  const icon = refresh.isPending ? <Spinner aria-hidden /> : <RefreshCwIcon />

  return (
    <Button
      variant="ghost"
      // Without a repository it waits, still focusable, so the keyboard
      // reaches it like every other toolbar action.
      disabled={!repositoryOpen || refresh.isPending}
      focusableWhenDisabled
      onClick={() => {
        refresh.mutate()
      }}
    >
      {icon}
      {t("toolbar.refresh")}
    </Button>
  )
}

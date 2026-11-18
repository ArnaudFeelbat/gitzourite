import type { ParseKeys } from "i18next"
import {
  ArrowDownToLineIcon,
  ArrowUpFromLineIcon,
  CloudDownloadIcon,
  GitBranchPlusIcon,
  RefreshCwIcon,
  type LucideIcon,
} from "lucide-react"
import { useMutation } from "@tanstack/react-query"
import type { ReactElement } from "react"
import { useTranslation } from "react-i18next"

import { useContainer } from "@/composition/container-context"
import {
  HeadSelector,
  RepositorySelector,
  useActiveRepository,
} from "@/modules/repositories"
import { Badge } from "@/shared/ui/components/ui/badge"
import { Button } from "@/shared/ui/components/ui/button"
import { Kbd } from "@/shared/ui/components/ui/kbd"
import { Separator } from "@/shared/ui/components/ui/separator"
import { Spinner } from "@/shared/ui/components/ui/spinner"
import { useReloadRepository } from "@/shared/ui/hooks/use-reload-repository"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/shared/ui/components/ui/tooltip"

interface RepositoryAction {
  readonly label: ParseKeys
  readonly hint: ParseKeys
  readonly Icon: LucideIcon
}

// GitKraken's order. Each stays disabled until the module that serves it
// lands.
const REPOSITORY_ACTIONS: readonly RepositoryAction[] = [
  {
    label: "toolbar.pull",
    hint: "toolbar.pullHint",
    Icon: ArrowDownToLineIcon,
  },
  {
    label: "toolbar.push",
    hint: "toolbar.pushHint",
    Icon: ArrowUpFromLineIcon,
  },
  {
    label: "toolbar.branchAction",
    hint: "toolbar.branchHint",
    Icon: GitBranchPlusIcon,
  },
  {
    label: "toolbar.fetch",
    hint: "toolbar.fetchHint",
    Icon: CloudDownloadIcon,
  },
]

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
        className="flex items-center gap-1"
      >
        <RepositorySelector />
        <HeadSelector />
        <Separator orientation="vertical" className="mx-1 h-6" />
        {REPOSITORY_ACTIONS.map(({ label, hint, Icon }) => (
          <DisabledWithReason
            key={label}
            trigger={
              <Button variant="ghost" disabled focusableWhenDisabled>
                <Icon />
                {t(label)}
              </Button>
            }
            hint={hint}
            reason={
              repositoryOpen ? "toolbar.notYet" : "toolbar.needsRepository"
            }
          />
        ))}
        <RefreshButton repositoryOpen={repositoryOpen} />
      </div>
      <div className="ml-auto flex items-center gap-2">
        {dataSource === "mock" && (
          <Tooltip>
            <TooltipTrigger render={<Badge variant="secondary" tabIndex={0} />}>
              {t("shell.mockData")}
            </TooltipTrigger>
            <TooltipContent>{t("shell.mockDataHint")}</TooltipContent>
          </Tooltip>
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

  if (!repositoryOpen) {
    return (
      <DisabledWithReason
        trigger={
          <Button variant="ghost" disabled focusableWhenDisabled>
            {icon}
            {t("toolbar.refresh")}
          </Button>
        }
        hint="toolbar.refreshHint"
        reason="toolbar.needsRepository"
      />
    )
  }
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            variant="ghost"
            disabled={refresh.isPending}
            focusableWhenDisabled
            onClick={() => {
              refresh.mutate()
            }}
          />
        }
      >
        {icon}
        {t("toolbar.refresh")}
      </TooltipTrigger>
      <TooltipContent>{t("toolbar.refreshHint")}</TooltipContent>
    </Tooltip>
  )
}

interface DisabledWithReasonProps {
  readonly trigger: ReactElement
  /** What the control does. */
  readonly hint: ParseKeys
  /** Why it does nothing yet. */
  readonly reason: ParseKeys
}

/**
 * A control that waits: for a repository, or for the module that serves
 * it. It stays focusable, so the keyboard reaches it and its tooltip says
 * why it does nothing yet.
 */
function DisabledWithReason({
  trigger,
  hint,
  reason,
}: DisabledWithReasonProps) {
  const { t } = useTranslation()

  return (
    <Tooltip>
      <TooltipTrigger render={trigger} />
      <TooltipContent>
        <div className="flex max-w-64 flex-col gap-1">
          <p>{t(hint)}</p>
          <p>{t(reason)}</p>
        </div>
      </TooltipContent>
    </Tooltip>
  )
}

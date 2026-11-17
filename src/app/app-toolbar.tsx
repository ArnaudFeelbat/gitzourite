import type { ParseKeys } from "i18next"
import {
  ArrowDownToLineIcon,
  ArrowUpFromLineIcon,
  ChevronDownIcon,
  CloudDownloadIcon,
  FolderGit2Icon,
  GitBranchIcon,
  GitBranchPlusIcon,
  RefreshCwIcon,
  type LucideIcon,
} from "lucide-react"
import type { ReactElement } from "react"
import { useTranslation } from "react-i18next"

import { useContainer } from "@/composition/container-context"
import { Badge } from "@/shared/ui/components/ui/badge"
import { Button } from "@/shared/ui/components/ui/button"
import { Kbd } from "@/shared/ui/components/ui/kbd"
import { Separator } from "@/shared/ui/components/ui/separator"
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

// GitKraken's order. Each stays disabled until a repository is open.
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
  {
    label: "toolbar.refresh",
    hint: "toolbar.refreshHint",
    Icon: RefreshCwIcon,
  },
]

interface AppToolbarProps {
  readonly onOpenPalette: () => void
}

export function AppToolbar({ onOpenPalette }: AppToolbarProps) {
  const { t } = useTranslation()
  const { dataSource } = useContainer()

  return (
    <header className="flex h-12 shrink-0 items-center gap-2 border-b px-3">
      <div
        role="toolbar"
        aria-label={t("toolbar.label")}
        className="flex items-center gap-1"
      >
        <DisabledWithReason
          trigger={
            <Button variant="outline" disabled focusableWhenDisabled>
              <FolderGit2Icon />
              {t("toolbar.repository")}
              <ChevronDownIcon data-icon="inline-end" />
            </Button>
          }
          hint={null}
        />
        <DisabledWithReason
          trigger={
            <Button variant="outline" disabled focusableWhenDisabled>
              <GitBranchIcon />
              {t("toolbar.branch")}
              <ChevronDownIcon data-icon="inline-end" />
            </Button>
          }
          hint={null}
        />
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
          />
        ))}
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

interface DisabledWithReasonProps {
  readonly trigger: ReactElement
  /** What the control does, when its label alone does not say it. */
  readonly hint: ParseKeys | null
}

/**
 * A control that waits for a repository. It stays focusable, so the keyboard
 * reaches it and its tooltip says why it does nothing yet.
 */
function DisabledWithReason({ trigger, hint }: DisabledWithReasonProps) {
  const { t } = useTranslation()

  return (
    <Tooltip>
      <TooltipTrigger render={trigger} />
      <TooltipContent>
        <div className="flex max-w-64 flex-col gap-1">
          {hint !== null && <p>{t(hint)}</p>}
          <p>{t("toolbar.needsRepository")}</p>
        </div>
      </TooltipContent>
    </Tooltip>
  )
}

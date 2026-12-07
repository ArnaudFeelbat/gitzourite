import { ArchiveIcon, ArchiveRestoreIcon, type LucideIcon } from "lucide-react"
import { useTranslation } from "react-i18next"

import { useActiveRepository } from "@/modules/repositories"
import { useChangedFileCount } from "@/modules/working-copy"
import { Button } from "@/shared/ui/components/ui/button"
import { Spinner } from "@/shared/ui/components/ui/spinner"

import { useStashActions } from "../hooks/use-stash-actions"
import { useStashList } from "../hooks/use-stashes"

interface ToolbarActionProps {
  readonly label: string
  readonly Icon: LucideIcon
  readonly running: boolean
  /** False when it does nothing now. */
  readonly enabled: boolean
  readonly onRun: () => void
}

/**
 * A toolbar button that shows it runs and cannot be sent twice; disabled,
 * it stays focusable.
 */
function ToolbarAction({
  label,
  Icon,
  running,
  enabled,
  onRun,
}: ToolbarActionProps) {
  return (
    <Button
      variant="ghost"
      disabled={!enabled || running}
      focusableWhenDisabled
      onClick={onRun}
    >
      {running ? <Spinner aria-hidden /> : <Icon />}
      {label}
    </Button>
  )
}

/**
 * The toolbar's Stash and Pop, after Branch as in GitKraken. Stash puts
 * every change aside at once, untracked files included: it waits while
 * the working copy has none. Pop brings back the newest stash the sidebar
 * lists, by its id: it waits while there is none. Both wait while any
 * stash operation runs.
 */
export function StashToolbarActions() {
  const { t } = useTranslation("stashes")
  const repository = useActiveRepository()
  const path = repository?.path ?? null
  const actions = useStashActions()
  const changes = useChangedFileCount(path)
  const newest = useStashList(path).data?.[0] ?? null
  const busy = actions.running !== null

  return (
    <>
      <ToolbarAction
        label={t("toolbar.stash")}
        Icon={ArchiveIcon}
        running={actions.running === "push"}
        enabled={path !== null && changes !== null && changes > 0 && !busy}
        onRun={() => {
          if (path !== null) {
            actions.push(path)
          }
        }}
      />
      <ToolbarAction
        label={t("toolbar.pop")}
        Icon={ArchiveRestoreIcon}
        running={actions.running === "pop"}
        enabled={path !== null && newest !== null && !busy}
        onRun={() => {
          if (path !== null && newest !== null) {
            actions.pop({ repository: path, stash: newest })
          }
        }}
      />
    </>
  )
}

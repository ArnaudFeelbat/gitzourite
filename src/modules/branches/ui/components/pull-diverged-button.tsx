import { useTranslation } from "react-i18next"
import { toast } from "sonner"

import { Button } from "@/shared/ui/components/ui/button"
import { Spinner } from "@/shared/ui/components/ui/spinner"
import { useCurrentBranchPull } from "@/shared/ui/hooks/use-current-branch-pull"

/**
 * The Pull of a toast saying `branch` diverged from its remote branch: the
 * toolbar's Pull, in the session's mode, then the toast goes. Disabled
 * while that pull would update another branch (HEAD moved since, or the
 * views have not read the checkout yet) or a pull runs.
 */
export function PullDivergedButton({
  branch,
  toastId,
}: {
  readonly branch: string
  readonly toastId: string
}) {
  const { t } = useTranslation("branches")
  const pull = useCurrentBranchPull()
  const ready = pull !== null && pull.branch === branch && !pull.running
  return (
    <Button
      size="sm"
      className="ml-auto shrink-0"
      disabled={!ready}
      onClick={() => {
        if (ready) {
          pull.pull()
          toast.dismiss(toastId)
        }
      }}
    >
      {pull?.running === true && <Spinner aria-hidden />}
      {t("checkout.pull")}
    </Button>
  )
}

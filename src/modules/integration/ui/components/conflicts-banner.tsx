import { TriangleAlertIcon } from "lucide-react"
import { useTranslation } from "react-i18next"

import {
  useActiveRepository,
  type RepositoryPath,
} from "@/modules/repositories"
import {
  Alert,
  AlertDescription,
  AlertTitle,
} from "@/shared/ui/components/ui/alert"
import { Button } from "@/shared/ui/components/ui/button"

import { useIntegrationActions } from "../hooks/use-integration-actions"
import { useOperationStatus } from "../hooks/use-integration"
import { AbortButton, ContinueButton } from "./resolution-buttons"
import { conflictCountText, operationTitle } from "./resolution-text"

/**
 * The bar above the centre screen while an operation is stopped in
 * progress, or files are unmerged without one: what it is, how many files
 * conflict, and the way to the conflicts, Continue and Abort.
 */
export function ConflictsBanner() {
  const repository = useActiveRepository()
  return repository === null ? null : (
    <OperationBanner key={repository.path} repository={repository.path} />
  )
}

function OperationBanner({
  repository,
}: {
  readonly repository: RepositoryPath
}) {
  const { t } = useTranslation("integration")
  const actions = useIntegrationActions()
  // Loading or failing, the section in the work in progress says so: the
  // bar stays out of the way until there is something to show.
  const status = useOperationStatus(repository).data
  if (
    status === undefined ||
    (status.kind === "idle" && status.conflicts.length === 0)
  ) {
    return null
  }
  return (
    <Alert className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-none border-x-0 border-t-0 px-3 py-2">
      <TriangleAlertIcon aria-hidden className="text-warning" />
      <div className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2">
        <AlertTitle>{operationTitle(status, t)}</AlertTitle>
        <AlertDescription className="text-xs">
          {conflictCountText(status, t)}
        </AlertDescription>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" size="sm" onClick={actions.showConflicts}>
          {t("conflicts.show")}
        </Button>
        {status.kind === "in-progress" && (
          <>
            <ContinueButton status={status} size="sm" />
            <AbortButton status={status} size="sm" />
          </>
        )}
      </div>
    </Alert>
  )
}

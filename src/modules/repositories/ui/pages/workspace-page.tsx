import { FolderXIcon, HistoryIcon } from "lucide-react"
import { useTranslation } from "react-i18next"

import { Button } from "@/shared/ui/components/ui/button"
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/shared/ui/components/ui/empty"
import { Skeleton } from "@/shared/ui/components/ui/skeleton"
import { gatewayErrorTextKey } from "@/shared/ui/lib/gateway-error-text"

import type { KnownRepository } from "../../domain/repository"
import { activeTab } from "../../domain/workspace"
import { NoRepository } from "../components/no-repository"
import { useRepository } from "../hooks/use-repository"
import { useCloseRepository, useWorkspace } from "../hooks/use-workspace"

/**
 * The centre panel: how to open a repository while none is, else the
 * repository shown. The history module will take that second place.
 */
export function WorkspacePage() {
  const { t } = useTranslation(["repositories", "common"])
  const workspace = useWorkspace()

  if (workspace.isPending) {
    return <CentreSkeleton label={t("workspace.restoring")} />
  }
  if (workspace.isError) {
    return (
      <Empty className="h-full">
        <EmptyHeader>
          <EmptyTitle>
            <h1>{t("workspace.failed")}</h1>
          </EmptyTitle>
          <EmptyDescription>
            {t(gatewayErrorTextKey(workspace.error.kind), { ns: "common" })}
          </EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Button
            onClick={() => {
              void workspace.refetch()
            }}
          >
            {t("workspace.retry")}
          </Button>
        </EmptyContent>
      </Empty>
    )
  }
  const shown = activeTab(workspace.data)
  return shown === null ? (
    <NoRepository recents={workspace.data.recents} />
  ) : (
    <RepositoryShown key={shown.path} known={shown} />
  )
}

function RepositoryShown({ known }: { readonly known: KnownRepository }) {
  const { t } = useTranslation(["repositories", "common"])
  const repository = useRepository(known)
  const close = useCloseRepository()

  if (repository.isPending) {
    return (
      <CentreSkeleton label={t("repository.reading", { name: known.name })} />
    )
  }
  if (repository.isError || !repository.data.ok) {
    return (
      <Empty className="h-full">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <FolderXIcon />
          </EmptyMedia>
          <EmptyTitle>
            <h1>{t("repository.goneTitle", { name: known.name })}</h1>
          </EmptyTitle>
          <EmptyDescription>
            {repository.isError
              ? t(gatewayErrorTextKey(repository.error.kind), { ns: "common" })
              : t("repository.goneDescription", { path: known.path })}
          </EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <div className="flex gap-2">
            <Button
              variant="outline"
              onClick={() => {
                void repository.refetch()
              }}
            >
              {t("workspace.retry")}
            </Button>
            <Button
              onClick={() => {
                close(known.path)
              }}
            >
              {t("actions.closeTab")}
            </Button>
          </div>
        </EmptyContent>
      </Empty>
    )
  }
  return (
    <Empty className="h-full">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <HistoryIcon />
        </EmptyMedia>
        <EmptyTitle>
          <h1>{repository.data.value.name}</h1>
        </EmptyTitle>
        <EmptyDescription>{t("repository.historyLater")}</EmptyDescription>
      </EmptyHeader>
    </Empty>
  )
}

function CentreSkeleton({ label }: { readonly label: string }) {
  return (
    <div
      role="status"
      aria-label={label}
      className="flex h-full flex-col gap-3 p-6"
    >
      {/* The shape of the history to come: a list of commit rows. */}
      {[0, 1, 2, 3, 4, 5].map((row) => (
        <Skeleton key={row} className="h-6 w-full" />
      ))}
    </div>
  )
}

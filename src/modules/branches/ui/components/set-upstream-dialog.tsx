import { useMutation } from "@tanstack/react-query"
import { useId, useState } from "react"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"

import { useContainer } from "@/composition/container-context"
import type { RepositoryPath } from "@/modules/repositories"
import { Button } from "@/shared/ui/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/shared/ui/components/ui/dialog"
import {
  Field,
  FieldDescription,
  FieldLabel,
} from "@/shared/ui/components/ui/field"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/ui/components/ui/select"
import { Skeleton } from "@/shared/ui/components/ui/skeleton"
import { Spinner } from "@/shared/ui/components/ui/spinner"
import { useReloadRepository } from "@/shared/ui/hooks/use-reload-repository"

import {
  DEFAULT_REMOTE,
  LOCAL_REMOTE,
  remoteBranchLabel,
  type LocalBranch,
  type RemoteBranch,
  type RemoteBranchRef,
} from "../../domain/branch"
import type { BranchName } from "../../domain/branch-name"
import type { SetUpstreamRequest } from "../../domain/operations"
import type { DialogRequest, OnRepository } from "../hooks/use-dialog-request"
import { useBranchList } from "../hooks/use-branches"
import { toastGatewayError } from "./outcome-toasts"

/** The upstream as git prints it: `origin/x`, or a local branch's name. */
function upstreamLabel(upstream: NonNullable<LocalBranch["upstream"]>): string {
  return upstream.remote === LOCAL_REMOTE
    ? upstream.name
    : remoteBranchLabel(upstream)
}

/**
 * The remote branch picked first: the one tracked, else origin's branch of
 * the same name, as a push would set it; else none.
 */
function initialPick(
  branch: LocalBranch,
  remote: readonly RemoteBranch[]
): RemoteBranchRef | null {
  const { upstream } = branch
  const tracked =
    upstream === null
      ? undefined
      : remote.find(
          (candidate) =>
            candidate.remote === upstream.remote &&
            candidate.name === upstream.name
        )
  const namesake = remote.find(
    (candidate) =>
      candidate.remote === DEFAULT_REMOTE && candidate.name === branch.name
  )
  const picked = tracked ?? namesake
  return picked === undefined
    ? null
    : { remote: picked.remote, name: picked.name }
}

/**
 * Chooses the remote branch a local branch tracks, among those fetched, or
 * stops it tracking any. Changes only the branch's configuration: nothing
 * is pushed or fetched. While git runs, the dialog can be neither sent
 * again nor closed.
 */
export function SetUpstreamDialog({
  dialog,
}: {
  readonly dialog: DialogRequest<OnRepository<BranchName>>
}) {
  const { t } = useTranslation("branches")
  const { branches } = useContainer()
  const reload = useReloadRepository()
  const setUpstream = useMutation({
    mutationFn: async ({
      repository,
      request,
    }: {
      readonly repository: RepositoryPath
      readonly request: SetUpstreamRequest
    }) => {
      await branches.operations.setUpstream(repository, request)
    },
    onSuccess: async (_, { request: { branch, upstream } }) => {
      dialog.close()
      toast.success(
        upstream === null
          ? t("upstream.unsetDone", { branch })
          : t("upstream.done", {
              branch,
              upstream: remoteBranchLabel(upstream),
            })
      )
      await reload()
    },
    onError: toastGatewayError,
  })

  const { request } = dialog
  return (
    <Dialog
      open={dialog.open}
      onOpenChange={(open) => {
        if (!open && !setUpstream.isPending) {
          dialog.close()
        }
      }}
    >
      <DialogContent showCloseButton={false} className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            {t("upstream.title", { branch: request?.subject ?? "" })}
          </DialogTitle>
          <DialogDescription>{t("upstream.description")}</DialogDescription>
        </DialogHeader>
        {request !== null && (
          <UpstreamPicker
            repository={request.repository}
            branch={request.subject}
            running={setUpstream.isPending}
            onCancel={dialog.close}
            onSubmit={(upstream) => {
              setUpstream.mutate({
                repository: request.repository,
                request: { branch: request.subject, upstream },
              })
            }}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}

interface UpstreamPickerProps {
  readonly repository: RepositoryPath
  readonly branch: BranchName
  readonly running: boolean
  readonly onCancel: () => void
  readonly onSubmit: (upstream: RemoteBranchRef | null) => void
}

/** Waits for the branches, then lets the person pick among them. */
function UpstreamPicker({
  repository,
  branch,
  running,
  onCancel,
  onSubmit,
}: UpstreamPickerProps) {
  const { t } = useTranslation("branches")
  const list = useBranchList(repository)
  const local = list.data?.local.find(({ name }) => name === branch)
  if (list.isPending) {
    return (
      <Skeleton aria-label={t("upstream.reading")} className="h-16 w-full" />
    )
  }
  if (list.isError || local === undefined) {
    return (
      <div role="alert" className="flex flex-col items-start gap-2">
        <p className="text-muted-foreground">{t("upstream.failed")}</p>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => {
            void list.refetch()
          }}
        >
          {t("section.retry")}
        </Button>
      </div>
    )
  }
  return (
    // Mounted once the branches are read, so the pick starts from them.
    <UpstreamForm
      branch={local}
      remote={list.data.remote}
      running={running}
      onCancel={onCancel}
      onSubmit={onSubmit}
    />
  )
}

interface UpstreamFormProps {
  readonly branch: LocalBranch
  readonly remote: readonly RemoteBranch[]
  readonly running: boolean
  readonly onCancel: () => void
  readonly onSubmit: (upstream: RemoteBranchRef | null) => void
}

function UpstreamForm({
  branch,
  remote,
  running,
  onCancel,
  onSubmit,
}: UpstreamFormProps) {
  const { t } = useTranslation("branches")
  const pickerId = useId()
  const [picked, setPicked] = useState(() => initialPick(branch, remote))
  const { upstream } = branch
  const items = remote.map((candidate) => ({
    value: remoteBranchLabel(candidate),
    label: remoteBranchLabel(candidate),
  }))
  const unchanged =
    picked !== null &&
    upstream !== null &&
    upstream.remote === picked.remote &&
    upstream.name === picked.name

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault()
        if (picked !== null && !unchanged) {
          onSubmit(picked)
        }
      }}
    >
      <Field>
        <FieldLabel htmlFor={pickerId}>{t("upstream.remoteBranch")}</FieldLabel>
        <Select
          items={items}
          value={picked === null ? null : remoteBranchLabel(picked)}
          disabled={running || remote.length === 0}
          onValueChange={(value) => {
            const candidate = remote.find(
              (each) => remoteBranchLabel(each) === value
            )
            if (candidate !== undefined) {
              setPicked({ remote: candidate.remote, name: candidate.name })
            }
          }}
        >
          <SelectTrigger id={pickerId} className="w-full">
            <SelectValue placeholder={t("upstream.placeholder")} />
          </SelectTrigger>
          <SelectContent>
            {items.map(({ value, label }) => (
              <SelectItem key={value} value={value}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <FieldDescription>
          {remote.length === 0
            ? t("upstream.noRemoteBranch")
            : upstream === null
              ? t("upstream.tracksNothing", { branch: branch.name })
              : t("upstream.tracks", {
                  branch: branch.name,
                  upstream: upstreamLabel(upstream),
                })}
        </FieldDescription>
      </Field>
      <DialogFooter>
        <Button
          type="button"
          variant="outline"
          disabled={running}
          onClick={onCancel}
        >
          {t("upstream.cancel")}
        </Button>
        {upstream !== null && (
          <Button
            type="button"
            variant="outline"
            disabled={running}
            onClick={() => {
              onSubmit(null)
            }}
          >
            {t("upstream.unset")}
          </Button>
        )}
        <Button
          type="submit"
          disabled={running || picked === null || unchanged}
        >
          {running && <Spinner aria-hidden />}
          {t("upstream.submit")}
        </Button>
      </DialogFooter>
    </form>
  )
}

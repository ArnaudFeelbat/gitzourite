import { useMutation } from "@tanstack/react-query"
import { CircleAlertIcon } from "lucide-react"
import { useId, useState } from "react"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"

import { useContainer } from "@/composition/container-context"
import { assertNever } from "@/shared/domain"
import { Alert, AlertTitle } from "@/shared/ui/components/ui/alert"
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
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldSet,
} from "@/shared/ui/components/ui/field"
import { Input } from "@/shared/ui/components/ui/input"
import { Spinner } from "@/shared/ui/components/ui/spinner"
import { useReloadRepository } from "@/shared/ui/hooks/use-reload-repository"
import { branchNameProblemText } from "@/shared/ui/lib/branch-name-problem-text"

import {
  branchNameProblem,
  parseBranchName,
  type BranchName,
} from "../../domain/branch-name"
import type {
  RenameBranchFailure,
  RenameBranchRequest,
} from "../../domain/operations"
import type { DialogRequest, OnRepository } from "../hooks/use-dialog-request"
import { GitDetails } from "./git-details"
import { toastGatewayError } from "./outcome-toasts"

type Translate = ReturnType<typeof useTranslation<"branches">>["t"]

function failureText(failure: RenameBranchFailure, t: Translate): string {
  switch (failure.kind) {
    case "invalid-name":
      return t("rename.failure.invalidName")
    case "branch-exists":
      return t("rename.failure.branchExists")
    default:
      return assertNever(failure)
  }
}

/**
 * Renames a local branch, the name it has typed in, checked as it is
 * edited against git's rules; git has the last word. The branch keeps its
 * upstream, and nothing changes on the remote. While git runs, the dialog
 * can be neither sent again nor closed.
 */
export function RenameBranchDialog({
  dialog,
}: {
  readonly dialog: DialogRequest<OnRepository<BranchName>>
}) {
  const { t } = useTranslation("branches")
  const { branches } = useContainer()
  const reload = useReloadRepository()
  const rename = useMutation({
    mutationFn: ({
      repository,
      request,
    }: {
      readonly repository: OnRepository<BranchName>["repository"]
      readonly request: RenameBranchRequest
    }) => branches.operations.rename(repository, request),
    onSuccess: async (outcome, { request }) => {
      if (!outcome.ok) {
        return
      }
      dialog.close()
      toast.success(
        t("rename.done", { branch: request.name, newName: outcome.value })
      )
      await reload()
    },
    onError: toastGatewayError,
  })

  const close = () => {
    rename.reset()
    dialog.close()
  }
  const { request } = dialog
  return (
    <Dialog
      open={dialog.open}
      onOpenChange={(open) => {
        if (!open && !rename.isPending) {
          close()
        }
      }}
    >
      <DialogContent showCloseButton={false} className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            {t("rename.title", { branch: request?.subject ?? "" })}
          </DialogTitle>
          <DialogDescription>{t("rename.description")}</DialogDescription>
        </DialogHeader>
        {request !== null && (
          // Mounted with the dialog, so each opening starts from the name.
          <RenameBranchForm
            current={request.subject}
            running={rename.isPending}
            failure={rename.data?.ok === false ? rename.data.error : null}
            onCancel={close}
            onSubmit={(newName) => {
              rename.mutate({
                repository: request.repository,
                request: { name: request.subject, newName },
              })
            }}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}

interface RenameBranchFormProps {
  readonly current: BranchName
  readonly running: boolean
  readonly failure: RenameBranchFailure | null
  readonly onCancel: () => void
  readonly onSubmit: (newName: BranchName) => void
}

function RenameBranchForm({
  current,
  running,
  failure,
  onCancel,
  onSubmit,
}: RenameBranchFormProps) {
  const { t } = useTranslation("branches")
  const { t: tCommon } = useTranslation("common")
  const nameId = useId()
  const [name, setName] = useState<string>(current)
  const problem = branchNameProblem(name)
  // The same name renames nothing: there is nothing to send.
  const unchanged = name === current

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault()
        const parsed = parseBranchName(name)
        if (parsed !== null && !unchanged) {
          onSubmit(parsed)
        }
      }}
    >
      <FieldSet disabled={running}>
        <FieldGroup>
          <Field data-invalid={problem !== null}>
            <FieldLabel htmlFor={nameId}>{t("rename.name")}</FieldLabel>
            <Input
              id={nameId}
              autoComplete="off"
              autoCapitalize="off"
              spellCheck={false}
              autoFocus
              onFocus={(event) => {
                event.currentTarget.select()
              }}
              aria-invalid={problem !== null}
              value={name}
              onChange={(event) => {
                setName(event.target.value)
              }}
            />
            {problem === null ? (
              <FieldDescription>{t("create.nameHint")}</FieldDescription>
            ) : (
              <FieldError>{branchNameProblemText(problem, tCommon)}</FieldError>
            )}
          </Field>
        </FieldGroup>
      </FieldSet>
      {failure !== null && (
        <Alert variant="destructive">
          <CircleAlertIcon />
          <AlertTitle className="whitespace-normal">
            {failureText(failure, t)}
          </AlertTitle>
          {failure.details !== null && (
            <div className="col-start-2">
              <GitDetails details={failure.details} />
            </div>
          )}
        </Alert>
      )}
      <DialogFooter>
        <Button
          type="button"
          variant="outline"
          disabled={running}
          onClick={onCancel}
        >
          {t("rename.cancel")}
        </Button>
        <Button
          type="submit"
          disabled={running || unchanged || problem !== null}
        >
          {running && <Spinner aria-hidden />}
          {running ? t("rename.submitting") : t("rename.submit")}
        </Button>
      </DialogFooter>
    </form>
  )
}

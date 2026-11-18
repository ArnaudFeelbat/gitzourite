import { useMutation } from "@tanstack/react-query"
import { CircleAlertIcon } from "lucide-react"
import { useId, useState } from "react"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"

import { useContainer } from "@/composition/container-context"
import { assertNever } from "@/shared/domain"
import { Alert, AlertTitle } from "@/shared/ui/components/ui/alert"
import { Button } from "@/shared/ui/components/ui/button"
import { Checkbox } from "@/shared/ui/components/ui/checkbox"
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

import {
  branchNameProblem,
  parseBranchName,
  type BranchNameProblem,
} from "../../domain/branch-name"
import type {
  CreateBranchFailure,
  CreateBranchRequest,
} from "../../domain/operations"
import type { CreateStart } from "../hooks/use-branch-actions"
import type { DialogRequest, OnRepository } from "../hooks/use-dialog-request"
import { GitDetails } from "./git-details"
import { toastGatewayError } from "./outcome-toasts"

type Translate = ReturnType<typeof useTranslation<"branches">>["t"]

/** Why the name typed is refused, in the reader's words. */
function problemText(problem: BranchNameProblem, t: Translate): string {
  switch (problem.kind) {
    case "empty":
      return t("create.problem.empty")
    case "starts-with-dash":
      return t("create.problem.startsWithDash")
    case "whitespace":
      return t("create.problem.whitespace")
    case "forbidden-character":
      return t("create.problem.forbiddenCharacter", {
        character: problem.character,
      })
    case "double-dot":
      return t("create.problem.doubleDot")
    case "misplaced-slash":
      return t("create.problem.misplacedSlash")
    case "misplaced-dot":
      return t("create.problem.misplacedDot")
    case "lock-suffix":
      return t("create.problem.lockSuffix")
    case "at-brace":
      return t("create.problem.atBrace")
    case "reserved":
      return t("create.problem.reserved")
    default:
      return assertNever(problem)
  }
}

function failureText(failure: CreateBranchFailure, t: Translate): string {
  switch (failure.kind) {
    case "invalid-name":
      return t("create.failure.invalidName")
    case "branch-exists":
      return t("create.failure.branchExists")
    case "would-overwrite":
      return t("create.failure.wouldOverwrite")
    case "start-not-found":
      return t("create.failure.startNotFound")
    default:
      return assertNever(failure)
  }
}

/**
 * Names a new branch at a start point, and switches to it unless asked not
 * to. The name is checked as it is typed against git's rules; git has the
 * last word. While git runs, the dialog can be neither sent again nor
 * closed.
 */
export function CreateBranchDialog({
  dialog,
}: {
  readonly dialog: DialogRequest<OnRepository<CreateStart>>
}) {
  const { t } = useTranslation("branches")
  const { branches } = useContainer()
  const reload = useReloadRepository()
  const create = useMutation({
    mutationFn: ({
      repository,
      request,
    }: {
      readonly repository: OnRepository<CreateStart>["repository"]
      readonly request: CreateBranchRequest
    }) => branches.operations.create(repository, request),
    onSuccess: async (outcome, { request }) => {
      if (!outcome.ok) {
        return
      }
      dialog.close()
      toast.success(
        request.checkout
          ? t("create.doneSwitched", { branch: outcome.value })
          : t("create.done", { branch: outcome.value })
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
        if (!open && !create.isPending) {
          create.reset()
          dialog.close()
        }
      }}
    >
      <DialogContent showCloseButton={false} className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t("create.title")}</DialogTitle>
          <DialogDescription>
            {t("create.description", { start: request?.subject.label ?? "" })}
          </DialogDescription>
        </DialogHeader>
        {request !== null && (
          // Mounted with the dialog, so each opening starts blank.
          <CreateBranchForm
            running={create.isPending}
            failure={create.data?.ok === false ? create.data.error : null}
            onCancel={() => {
              create.reset()
              dialog.close()
            }}
            onSubmit={(name, checkout) => {
              create.mutate({
                repository: request.repository,
                request: { name, start: request.subject.start, checkout },
              })
            }}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}

interface CreateBranchFormProps {
  readonly running: boolean
  readonly failure: CreateBranchFailure | null
  readonly onCancel: () => void
  readonly onSubmit: (
    name: NonNullable<ReturnType<typeof parseBranchName>>,
    checkout: boolean
  ) => void
}

function CreateBranchForm({
  running,
  failure,
  onCancel,
  onSubmit,
}: CreateBranchFormProps) {
  const { t } = useTranslation("branches")
  const nameId = useId()
  const switchId = useId()
  const [name, setName] = useState("")
  const [checkout, setCheckout] = useState(true)
  // A problem shows once something was typed or sent, not on an empty
  // field the person has not reached yet.
  const [touched, setTouched] = useState(false)
  const problem = branchNameProblem(name)
  const shownProblem = touched ? problem : null

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault()
        setTouched(true)
        const parsed = parseBranchName(name)
        if (parsed !== null) {
          onSubmit(parsed, checkout)
        }
      }}
    >
      <FieldSet disabled={running}>
        <FieldGroup>
          <Field data-invalid={shownProblem !== null}>
            <FieldLabel htmlFor={nameId}>{t("create.name")}</FieldLabel>
            <Input
              id={nameId}
              autoComplete="off"
              autoCapitalize="off"
              spellCheck={false}
              autoFocus
              placeholder={t("create.namePlaceholder")}
              aria-invalid={shownProblem !== null}
              value={name}
              onChange={(event) => {
                setName(event.target.value)
                setTouched(true)
              }}
            />
            {shownProblem === null ? (
              <FieldDescription>{t("create.nameHint")}</FieldDescription>
            ) : (
              <FieldError>{problemText(shownProblem, t)}</FieldError>
            )}
          </Field>
          <Field orientation="horizontal">
            <Checkbox
              id={switchId}
              checked={checkout}
              onCheckedChange={(checked) => {
                setCheckout(checked)
              }}
            />
            <FieldLabel htmlFor={switchId}>{t("create.switch")}</FieldLabel>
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
          {t("create.cancel")}
        </Button>
        <Button type="submit" disabled={running}>
          {running && <Spinner aria-hidden />}
          {running ? t("create.submitting") : t("create.submit")}
        </Button>
      </DialogFooter>
    </form>
  )
}

import { useMutation } from "@tanstack/react-query"
import { useId, useState } from "react"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"

import { useContainer } from "@/composition/container-context"
import {
  assertNever,
  branchNameProblem,
  parseBranchName,
  type BranchName,
} from "@/shared/domain"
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
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/shared/ui/components/ui/input-group"
import { Spinner } from "@/shared/ui/components/ui/spinner"
import { branchNameProblemText } from "@/shared/ui/lib/branch-name-problem-text"
import { gatewayErrorTextKey } from "@/shared/ui/lib/gateway-error-text"

import type { WorktreeFailure } from "../../application/ports/worktrees"
import { parseFolderName, type FolderNameError } from "../../domain/clone-url"
import {
  childFolder,
  parentFolderOf,
  parseFolderPath,
  type FolderPath,
} from "../../domain/path"
import { shortSha } from "../../domain/repository"
import {
  suggestedWorktreeFolderName,
  type WorktreeStart,
} from "../../domain/worktree"
import type {
  CreateWorktreeRequest,
  WorktreeSubject,
} from "../hooks/use-start-create-worktree"
import { toastGatewayError, useCreateWorktree } from "../hooks/use-workspace"
import { GitProblem } from "./git-problem"

type Translate = ReturnType<typeof useTranslation<"repositories">>["t"]

interface CreateWorktreeDialogProps {
  readonly open: boolean
  /** Kept once the dialog closes, so its text stays while it animates out. */
  readonly request: CreateWorktreeRequest | null
  readonly onClose: () => void
}

/**
 * Adds a work tree of the repository shown, in a folder chosen beside it
 * by default, then opens it in a tab and shows it. While git runs, the
 * dialog says so and can be neither sent again nor closed.
 */
export function CreateWorktreeDialog({
  open,
  request,
  onClose,
}: CreateWorktreeDialogProps) {
  const { t } = useTranslation("repositories")
  const create = useCreateWorktree(({ repository }) => {
    onClose()
    toast.success(t("worktree.done", { name: repository.name }), {
      description: repository.path,
    })
  })
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && !create.isPending) {
          // The next opening starts without the last one's failure.
          create.reset()
          onClose()
        }
      }}
    >
      <DialogContent showCloseButton={false} className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t("worktree.title")}</DialogTitle>
          <DialogDescription>
            {request === null ? null : subjectDescription(request.subject, t)}
          </DialogDescription>
        </DialogHeader>
        {request !== null && (
          // Mounted with the dialog, so each opening starts blank.
          <CreateWorktreeForm
            request={request}
            create={create}
            onCancel={() => {
              create.reset()
              onClose()
            }}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}

function subjectDescription(subject: WorktreeSubject, t: Translate): string {
  switch (subject.kind) {
    case "detached":
      return t("worktree.description.detached", {
        sha: shortSha(subject.commit),
      })
    case "branch":
      return t("worktree.description.branch", { branch: subject.branch })
    case "new-branch":
      return t("worktree.description.newBranch", {
        sha: shortSha(subject.commit),
      })
    default:
      return assertNever(subject)
  }
}

/** The folder name offered for what the work tree checks out. */
function offeredFolderName(
  { repository, subject }: CreateWorktreeRequest,
  branchName: string
): string {
  switch (subject.kind) {
    case "detached":
      return suggestedWorktreeFolderName(
        repository.name,
        shortSha(subject.commit)
      )
    case "branch":
      return suggestedWorktreeFolderName(repository.name, subject.branch)
    case "new-branch":
      return branchName === ""
        ? ""
        : suggestedWorktreeFolderName(repository.name, branchName)
    default:
      return assertNever(subject)
  }
}

/** What git checks out, once the new branch's name, if any, is valid. */
function startOf(
  subject: WorktreeSubject,
  branch: BranchName | null
): WorktreeStart | null {
  switch (subject.kind) {
    case "detached":
      return { kind: "detached", commit: subject.commit }
    case "branch":
      return { kind: "branch", branch: subject.branch }
    case "new-branch":
      return branch === null
        ? null
        : { kind: "new-branch", branch, commit: subject.commit }
    default:
      return assertNever(subject)
  }
}

interface CreateWorktreeFormProps {
  readonly request: CreateWorktreeRequest
  readonly create: ReturnType<typeof useCreateWorktree>
  readonly onCancel: () => void
}

function CreateWorktreeForm({
  request,
  create,
  onCancel,
}: CreateWorktreeFormProps) {
  const { t } = useTranslation("repositories")
  const { t: tCommon } = useTranslation("common")
  const { repositories } = useContainer()
  const branchId = useId()
  const parentId = useId()
  const nameId = useId()
  const asksBranch = request.subject.kind === "new-branch"
  const [branchName, setBranchName] = useState("")
  const [parent, setParent] = useState<string>(
    parentFolderOf(request.repository.path)
  )
  // Null while the folder name follows what is checked out; the name typed
  // by hand once the person edits it.
  const [typedName, setTypedName] = useState<string | null>(null)
  // Problems show once the person typed or sent, not on fields not reached.
  const [branchTouched, setBranchTouched] = useState(false)
  const [submitted, setSubmitted] = useState(false)
  const chooseParent = useMutation({
    mutationFn: () =>
      repositories.folders.choose(
        "worktree-destination",
        t("worktree.pickerTitle")
      ),
    onSuccess: (choice) => {
      if (choice.kind === "chosen") {
        setParent(choice.folder)
      }
    },
    onError: toastGatewayError,
  })

  const folderName = typedName ?? offeredFolderName(request, branchName)
  const branchProblem = asksBranch ? branchNameProblem(branchName) : null
  const shownBranchProblem = branchTouched || submitted ? branchProblem : null
  const parentFolder = parseFolderPath(parent)
  const name = parseFolderName(folderName)
  const destination: FolderPath | null =
    parentFolder !== null && name.ok
      ? childFolder(parentFolder, name.value)
      : null
  const running = create.isPending
  const failure = create.data?.ok === false ? create.data.error : null

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault()
        setSubmitted(true)
        const start = startOf(request.subject, parseBranchName(branchName))
        if (start !== null && destination !== null && !running) {
          create.mutate({
            repository: request.repository.path,
            destination,
            start,
          })
        }
      }}
    >
      <FieldSet disabled={running}>
        <FieldGroup>
          {asksBranch && (
            <Field data-invalid={shownBranchProblem !== null}>
              <FieldLabel htmlFor={branchId}>
                {t("worktree.branchName")}
              </FieldLabel>
              <Input
                id={branchId}
                autoComplete="off"
                autoCapitalize="off"
                spellCheck={false}
                autoFocus
                aria-invalid={shownBranchProblem !== null}
                value={branchName}
                onChange={(event) => {
                  setBranchName(event.target.value)
                  setBranchTouched(true)
                }}
              />
              {shownBranchProblem !== null && (
                <FieldError>
                  {branchNameProblemText(shownBranchProblem, tCommon)}
                </FieldError>
              )}
            </Field>
          )}
          <Field data-invalid={submitted && parentFolder === null}>
            <FieldLabel htmlFor={parentId}>{t("worktree.parent")}</FieldLabel>
            <InputGroup>
              <InputGroupInput
                id={parentId}
                readOnly
                placeholder={t("worktree.noParent")}
                aria-invalid={submitted && parentFolder === null}
                value={parent}
              />
              <InputGroupAddon align="inline-end">
                <InputGroupButton
                  disabled={chooseParent.isPending}
                  onClick={() => {
                    chooseParent.mutate()
                  }}
                >
                  {t("worktree.chooseParent")}
                </InputGroupButton>
              </InputGroupAddon>
            </InputGroup>
            {submitted && parentFolder === null && (
              <FieldError>{t("worktree.errors.parentMissing")}</FieldError>
            )}
          </Field>
          <Field data-invalid={submitted && !name.ok}>
            <FieldLabel htmlFor={nameId}>{t("worktree.name")}</FieldLabel>
            <Input
              id={nameId}
              autoComplete="off"
              spellCheck={false}
              aria-invalid={submitted && !name.ok}
              value={folderName}
              onChange={(event) => {
                setTypedName(event.target.value)
              }}
            />
            {destination !== null && (
              <FieldDescription className="break-all">
                {t("worktree.destination", { path: destination })}
              </FieldDescription>
            )}
            {submitted && !name.ok && (
              <FieldError>{folderNameMessage(name.error, t)}</FieldError>
            )}
          </Field>
        </FieldGroup>
      </FieldSet>
      {running && (
        <p role="status" className="text-shimmer text-sm">
          {t("worktree.running")}
        </p>
      )}
      {failure !== null && (
        <GitProblem
          title={failureText(failure, create.variables?.start, t, {
            path: create.variables?.destination ?? "",
          })}
          details={failure.details}
        />
      )}
      {create.error !== null && (
        <GitProblem
          title={t(gatewayErrorTextKey(create.error.kind), { ns: "common" })}
          details={create.error.details}
        />
      )}
      <DialogFooter>
        <Button
          type="button"
          variant="outline"
          disabled={running}
          onClick={onCancel}
        >
          {t("worktree.cancel")}
        </Button>
        <Button type="submit" disabled={running}>
          {running && <Spinner aria-hidden />}
          {running ? t("worktree.submitting") : t("worktree.submit")}
        </Button>
      </DialogFooter>
    </form>
  )
}

function folderNameMessage(error: FolderNameError, t: Translate): string {
  switch (error) {
    case "empty":
      return t("worktree.errors.nameEmpty")
    case "has-separator":
      return t("worktree.errors.nameSeparator")
    case "reserved":
      return t("worktree.errors.nameReserved")
    default:
      return assertNever(error)
  }
}

/** The branch a start names, for a refusal that names it. */
function branchOf(start: WorktreeStart | undefined): string {
  return start === undefined || start.kind === "detached" ? "" : start.branch
}

function failureText(
  failure: WorktreeFailure,
  start: WorktreeStart | undefined,
  t: Translate,
  { path }: { readonly path: string }
): string {
  switch (failure.kind) {
    case "destination-exists":
      return t("worktree.failures.destinationExists", { path })
    case "branch-checked-out":
      return t("worktree.failures.branchCheckedOut", {
        branch: branchOf(start),
      })
    case "branch-exists":
      return t("worktree.failures.branchExists", { branch: branchOf(start) })
    case "invalid-branch-name":
      return t("worktree.failures.invalidBranchName")
    case "start-missing":
      return t("worktree.failures.startMissing")
    default:
      return assertNever(failure.kind)
  }
}

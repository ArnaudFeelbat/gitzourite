import { useId, useState } from "react"
import { useTranslation } from "react-i18next"

import { remoteBranchLabel } from "@/modules/branches"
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
  FieldContent,
  FieldDescription,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from "@/shared/ui/components/ui/field"
import {
  RadioGroup,
  RadioGroupItem,
} from "@/shared/ui/components/ui/radio-group"
import { Spinner } from "@/shared/ui/components/ui/spinner"

import { pullModesFor, type PullMode } from "../../domain/pull"
import type { DialogRequest, OnRepository } from "../hooks/use-dialog-request"
import type { PullIntoStart } from "../hooks/use-integration-actions"
import { pullModeHint, pullModeName } from "./pull-text"

interface PullIntoDialogProps {
  readonly dialog: DialogRequest<OnRepository<PullIntoStart>>
  /** The mode chosen first: the session's. */
  readonly initialMode: PullMode
  readonly running: boolean
  readonly onPull: (start: OnRepository<PullIntoStart>, mode: PullMode) => void
}

/**
 * Chooses how a remote branch's commits come into the branch checked out:
 * merge, rebase or fast-forward only. While git runs, the dialog can be
 * neither sent again nor closed.
 */
export function PullIntoDialog({
  dialog,
  initialMode,
  running,
  onPull,
}: PullIntoDialogProps) {
  const { t } = useTranslation("integration")
  const { request } = dialog
  const from = request === null ? "" : remoteBranchLabel(request.subject)
  const into = request?.subject.into ?? ""
  return (
    <Dialog
      open={dialog.open}
      onOpenChange={(open) => {
        if (!open && !running) {
          dialog.close()
        }
      }}
    >
      <DialogContent showCloseButton={false} className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="break-words">
            {t("pull.dialog.title", { from, into })}
          </DialogTitle>
          <DialogDescription>{t("pull.dialog.description")}</DialogDescription>
        </DialogHeader>
        {request !== null && (
          // Mounted with the dialog, so each opening starts from the
          // session's mode.
          <PullIntoForm
            initialMode={initialMode}
            intoCheckedOut={request.subject.intoCheckedOut}
            running={running}
            onCancel={dialog.close}
            onSubmit={(mode) => {
              onPull(request, mode)
            }}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}

interface PullIntoFormProps {
  readonly initialMode: PullMode
  readonly intoCheckedOut: boolean
  readonly running: boolean
  readonly onCancel: () => void
  readonly onSubmit: (mode: PullMode) => void
}

function PullIntoForm({
  initialMode,
  intoCheckedOut,
  running,
  onCancel,
  onSubmit,
}: PullIntoFormProps) {
  const { t } = useTranslation("integration")
  const legendId = useId()
  const modes = pullModesFor(intoCheckedOut)
  const [mode, setMode] = useState(
    modes.includes(initialMode) ? initialMode : (modes[0] ?? initialMode)
  )
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault()
        if (!running) {
          onSubmit(mode)
        }
      }}
    >
      <FieldSet disabled={running}>
        <FieldLegend id={legendId} variant="label">
          {t("pull.dialog.mode")}
        </FieldLegend>
        <RadioGroup
          aria-labelledby={legendId}
          value={mode}
          onValueChange={(value) => {
            const picked = modes.find((candidate) => candidate === value)
            if (picked !== undefined) {
              setMode(picked)
            }
          }}
        >
          {modes.map((candidate) => (
            <PullModeOption key={candidate} mode={candidate} />
          ))}
        </RadioGroup>
      </FieldSet>
      <DialogFooter>
        <Button
          type="button"
          variant="outline"
          disabled={running}
          onClick={onCancel}
        >
          {t("pull.dialog.cancel")}
        </Button>
        <Button type="submit" disabled={running} focusableWhenDisabled>
          {running && <Spinner aria-hidden />}
          {running ? t("pull.dialog.submitting") : t("pull.dialog.submit")}
        </Button>
      </DialogFooter>
    </form>
  )
}

function PullModeOption({ mode }: { readonly mode: PullMode }) {
  const { t } = useTranslation("integration")
  const id = useId()
  const descriptionId = useId()
  return (
    <Field orientation="horizontal">
      <RadioGroupItem id={id} value={mode} aria-describedby={descriptionId} />
      <FieldContent>
        <FieldLabel htmlFor={id}>{pullModeName(mode, t)}</FieldLabel>
        <FieldDescription id={descriptionId}>
          {pullModeHint(mode, t)}
        </FieldDescription>
      </FieldContent>
    </Field>
  )
}

import { TriangleAlertIcon } from "lucide-react"
import { useEffect, useId, type KeyboardEvent } from "react"
import { useTranslation } from "react-i18next"

import type { RepositoryPath } from "@/modules/repositories"
import { Alert, AlertDescription } from "@/shared/ui/components/ui/alert"
import { Button } from "@/shared/ui/components/ui/button"
import { Checkbox } from "@/shared/ui/components/ui/checkbox"
import { Field, FieldLabel } from "@/shared/ui/components/ui/field"
import { Input } from "@/shared/ui/components/ui/input"
import { Kbd } from "@/shared/ui/components/ui/kbd"
import { Spinner } from "@/shared/ui/components/ui/spinner"
import { Textarea } from "@/shared/ui/components/ui/textarea"
import { cn } from "@/shared/ui/lib/utils"

import {
  cleanAfterCommit,
  commitBlocker,
  withAmend,
} from "../../domain/commit-draft"
import {
  BODY_LINE_LENGTH_HINT,
  SUMMARY_LENGTH_HINT,
  characterCount,
  commitMessageHints,
  parseCommitMessage,
} from "../../domain/commit-message"
import type { WorkingCopyStatus } from "../../domain/working-copy-status"
import { useCommitActions } from "../hooks/use-commit-actions"
import { useLastCommit } from "../hooks/use-working-copy"

interface CommitFormProps {
  readonly repository: RepositoryPath
  readonly status: WorkingCopyStatus
}

/**
 * The message of the next commit, and the button that makes it: labelled
 * with what it does, disabled with the reason while it cannot, and sent
 * with Cmd+Enter from either field. Amend replaces the last commit, its
 * message filling empty fields.
 */
export function CommitForm({ repository, status }: CommitFormProps) {
  const { t, i18n } = useTranslation("workingCopy")
  const actions = useCommitActions()
  const lastCommit = useLastCommit(repository)
  const draft = actions.draftOf(repository)
  const summaryId = useId()
  const descriptionId = useId()
  const amendId = useId()
  const reasonId = useId()
  const hintsId = useId()
  const last = lastCommit.data ?? null
  const blocker = commitBlocker(status, draft, last !== null)
  const hints = commitMessageHints(draft.summary, draft.description)
  const summaryLength = characterCount(draft.summary.trim())
  const { summaryField, takeFocusRequest } = actions

  // Focus is a DOM matter: the palette's "Commit…" may have asked for it
  // before the form showed.
  useEffect(() => {
    if (takeFocusRequest()) {
      summaryField.current?.focus()
    }
  }, [summaryField, takeFocusRequest])

  const submit = () => {
    const message = parseCommitMessage(draft.summary, draft.description)
    if (blocker !== null || !message.ok || actions.committing) {
      return
    }
    actions.commit(
      repository,
      { message: message.value, amend: draft.amend },
      !draft.amend && cleanAfterCommit(status)
    )
  }
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
      event.preventDefault()
      submit()
    }
  }
  const stagedCount = status.staged.length

  return (
    <form
      aria-label={t("commit.label")}
      className="flex shrink-0 flex-col gap-2 border-t p-3"
      onSubmit={(event) => {
        event.preventDefault()
        submit()
      }}
    >
      <Field>
        <div className="flex items-baseline justify-between gap-2">
          <FieldLabel htmlFor={summaryId}>{t("commit.summary")}</FieldLabel>
          <span
            aria-hidden
            className={cn(
              "text-xs text-muted-foreground tabular-nums",
              summaryLength > SUMMARY_LENGTH_HINT && "text-warning"
            )}
          >
            {t("commit.count", {
              length: summaryLength,
              limit: SUMMARY_LENGTH_HINT,
            })}
          </span>
        </div>
        <Input
          ref={summaryField}
          id={summaryId}
          value={draft.summary}
          placeholder={t("commit.summaryPlaceholder")}
          autoComplete="off"
          spellCheck
          aria-describedby={hints.length > 0 ? hintsId : undefined}
          onChange={(event) => {
            actions.setDraft(repository, {
              ...draft,
              summary: event.target.value,
            })
          }}
          onKeyDown={onKeyDown}
        />
      </Field>
      <Field>
        <FieldLabel htmlFor={descriptionId} className="sr-only">
          {t("commit.description")}
        </FieldLabel>
        <Textarea
          id={descriptionId}
          value={draft.description}
          placeholder={t("commit.descriptionPlaceholder")}
          spellCheck
          className="max-h-48 min-h-16 font-mono text-xs md:text-xs"
          onChange={(event) => {
            actions.setDraft(repository, {
              ...draft,
              description: event.target.value,
            })
          }}
          onKeyDown={onKeyDown}
        />
      </Field>
      {hints.length > 0 && (
        <ul id={hintsId} className="flex flex-col gap-0.5 text-xs text-warning">
          {hints.map((hint) =>
            hint.kind === "summary-long" ? (
              <li key={hint.kind}>
                {t("commit.summaryLong", { limit: SUMMARY_LENGTH_HINT })}
              </li>
            ) : (
              <li key={hint.kind}>
                {t("commit.bodyLineLong", {
                  line: new Intl.NumberFormat(i18n.language).format(hint.line),
                  limit: BODY_LINE_LENGTH_HINT,
                })}
              </li>
            )
          )}
        </ul>
      )}
      <Field orientation="horizontal">
        <Checkbox
          id={amendId}
          checked={draft.amend}
          disabled={last === null}
          onCheckedChange={(checked) => {
            actions.setDraft(
              repository,
              withAmend(draft, checked, last?.message ?? null)
            )
          }}
        />
        <FieldLabel htmlFor={amendId}>{t("commit.amend")}</FieldLabel>
      </Field>
      {draft.amend && last?.pushed === true && (
        <Alert>
          <TriangleAlertIcon />
          <AlertDescription>{t("commit.amendPushed")}</AlertDescription>
        </Alert>
      )}
      <Button
        type="submit"
        disabled={blocker !== null || actions.committing}
        focusableWhenDisabled
        aria-keyshortcuts="Meta+Enter"
        aria-describedby={blocker === null ? undefined : reasonId}
      >
        {actions.committing && <Spinner aria-hidden />}
        {draft.amend
          ? t("commit.submitAmend")
          : t("commit.submit", {
              count: stagedCount,
              formattedCount: new Intl.NumberFormat(i18n.language).format(
                stagedCount
              ),
            })}
        <Kbd aria-hidden>{t("commit.shortcut")}</Kbd>
      </Button>
      {blocker !== null && (
        <p id={reasonId} className="text-xs text-muted-foreground">
          {t(`commit.blocked.${blocker}`)}
        </p>
      )}
    </form>
  )
}

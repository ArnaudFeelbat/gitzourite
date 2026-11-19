import { CircleAlertIcon, InfoIcon } from "lucide-react"
import { useId, useState, type RefObject } from "react"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"

import type { GatewayError } from "@/shared/application"
import {
  Alert,
  AlertDescription,
  AlertTitle,
} from "@/shared/ui/components/ui/alert"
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
  FieldLabel,
  FieldSet,
} from "@/shared/ui/components/ui/field"
import { Input } from "@/shared/ui/components/ui/input"
import { Spinner } from "@/shared/ui/components/ui/spinner"

import type { TokenRefusal } from "../../domain/credentials"
import { useGitHubErrorText } from "../hooks/github-error-text"
import { useSaveGitHubToken } from "../hooks/use-github-account"
import { useGitHubSignIn } from "../hooks/use-pull-requests"
import { CommandLine, GH_LOGIN } from "./command-line"
import { GatewayDetails } from "./gateway-details"

interface ConnectGitHubDialogProps {
  readonly open: boolean
  /** Where the keyboard goes back to on close; null: where it was. */
  readonly opener: HTMLElement | null
  /**
   * Where it goes when the opener is gone: signing in or out replaces the
   * section's buttons, and the keyboard would be left on the page.
   */
  readonly fallback: RefObject<HTMLElement | null>
  readonly onClose: () => void
}

/**
 * Gives GitZourite a GitHub token, one of two ways: `gh auth login` in a
 * terminal, which the app picks up on Refresh, or a personal access token
 * pasted here and kept in the macOS Keychain. The token is never shown,
 * and is dropped from the field as the dialog closes. While the Keychain
 * works, the dialog can be neither sent again nor closed.
 */
export function ConnectGitHubDialog({
  open,
  opener,
  fallback,
  onClose,
}: ConnectGitHubDialogProps) {
  const { t } = useTranslation("pullRequests")
  const [token, setToken] = useState("")
  const save = useSaveGitHubToken(token)

  const close = () => {
    if (save.isPending) {
      return
    }
    setToken("")
    save.reset()
    onClose()
  }
  const send = () => {
    // One save at a time: the button is disabled, Enter is not.
    if (save.isPending) {
      return
    }
    save.mutate(undefined, {
      onSuccess: (outcome) => {
        if (outcome.ok) {
          close()
          toast.success(t("connectDialog.saved"))
        }
      },
    })
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          close()
        }
      }}
    >
      <DialogContent
        showCloseButton={false}
        className="sm:max-w-lg"
        finalFocus={() =>
          opener?.isConnected === true ? opener : (fallback.current ?? true)
        }
      >
        <form
          className="flex min-w-0 flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault()
            send()
          }}
        >
          <DialogHeader>
            <DialogTitle>{t("connectDialog.title")}</DialogTitle>
            <DialogDescription>
              {t("connectDialog.description")}
            </DialogDescription>
          </DialogHeader>
          <GhFirstNote />
          <GhWay />
          <TokenField
            token={token}
            refusal={
              save.data !== undefined && !save.data.ok ? save.data.error : null
            }
            running={save.isPending}
            onChange={(typed) => {
              setToken(typed)
              // A refusal is about the token sent, not the one being typed.
              if (!save.isPending) {
                save.reset()
              }
            }}
          />
          {save.error !== null && (
            <FailureAlert failure={save.error} onRetry={send} />
          )}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={save.isPending}
              onClick={close}
            >
              {t("connectDialog.cancel")}
            </Button>
            <Button
              type="submit"
              disabled={save.isPending}
              focusableWhenDisabled
            >
              {save.isPending && <Spinner aria-hidden />}
              {save.isPending
                ? t("connectDialog.submitting")
                : t("connectDialog.submit")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

/**
 * While `gh` is logged in, its token is the one used: a pasted one would
 * change nothing. Asked here, mounted only while the dialog shows: an
 * observer that skips its read would leave the sign-in query without a
 * function for the next invalidation to call.
 */
function GhFirstNote() {
  const { t } = useTranslation("pullRequests")
  const signIn = useGitHubSignIn(true)
  if (signIn.data?.kind !== "signed-in" || signIn.data.source !== "gh") {
    return null
  }
  return (
    <Alert>
      <InfoIcon />
      <AlertTitle className="whitespace-normal">
        {t("connectDialog.ghFirst")}
      </AlertTitle>
    </Alert>
  )
}

/** The first way: `gh`'s login, read again on Refresh. */
function GhWay() {
  const { t } = useTranslation("pullRequests")
  const headingId = useId()
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-1.5">
      <h3 id={headingId} className="font-medium">
        {t("connectDialog.gh.heading")}
      </h3>
      <p className="text-muted-foreground">{t("connectDialog.gh.run")}</p>
      <p>
        <CommandLine command={GH_LOGIN} />
      </p>
      <p className="text-muted-foreground">{t("connectDialog.gh.then")}</p>
    </section>
  )
}

interface TokenFieldProps {
  readonly token: string
  readonly refusal: TokenRefusal | null
  readonly running: boolean
  readonly onChange: (token: string) => void
}

/** The second way: a personal access token, never echoed. */
function TokenField({ token, refusal, running, onChange }: TokenFieldProps) {
  const { t } = useTranslation("pullRequests")
  const id = useId()
  const errorId = useId()
  const scopesId = useId()
  const keptId = useId()
  const invalid = refusal !== null
  return (
    <FieldSet className="gap-1.5">
      <h3 className="font-medium">{t("connectDialog.token.heading")}</h3>
      <Field data-invalid={invalid}>
        <FieldLabel htmlFor={id}>{t("connectDialog.token.label")}</FieldLabel>
        <Input
          id={id}
          type="password"
          // A secret: no browser autofill, suggestion or spelling service.
          autoComplete="off"
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          // Read-only rather than disabled while it is sent: a disabled
          // field drops the keyboard out of the dialog.
          readOnly={running}
          aria-invalid={invalid}
          aria-describedby={
            invalid
              ? `${errorId} ${scopesId} ${keptId}`
              : `${scopesId} ${keptId}`
          }
          value={token}
          onChange={(event) => {
            onChange(event.target.value)
          }}
        />
        {invalid && (
          <FieldError id={errorId}>
            {t("connectDialog.token.invalid")}
          </FieldError>
        )}
        <FieldDescription id={scopesId}>
          {t("connectDialog.token.scopes")}
        </FieldDescription>
        <FieldDescription id={keptId}>
          {t("connectDialog.token.kept")}
        </FieldDescription>
      </Field>
    </FieldSet>
  )
}

function FailureAlert({
  failure,
  onRetry,
}: {
  readonly failure: GatewayError
  readonly onRetry: () => void
}) {
  const { t } = useTranslation("pullRequests")
  const gitHubErrorText = useGitHubErrorText()
  return (
    <Alert variant="destructive">
      <CircleAlertIcon />
      <AlertTitle className="whitespace-normal">
        {t("connectDialog.failed")}
      </AlertTitle>
      <AlertDescription className="flex flex-col items-start gap-2">
        <p>{gitHubErrorText(failure.kind)}</p>
        <Button type="button" variant="outline" size="sm" onClick={onRetry}>
          {t("connectDialog.retry")}
        </Button>
        {failure.details !== null && (
          <GatewayDetails details={failure.details} />
        )}
      </AlertDescription>
    </Alert>
  )
}

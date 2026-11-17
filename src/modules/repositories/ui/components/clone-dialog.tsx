import { useMutation } from "@tanstack/react-query"
import { ChevronRightIcon, CircleAlertIcon } from "lucide-react"
import { useWatch } from "react-hook-form"
import { useTranslation } from "react-i18next"

import { useContainer } from "@/composition/container-context"
import { assertNever } from "@/shared/domain"
import {
  Alert,
  AlertDescription,
  AlertTitle,
} from "@/shared/ui/components/ui/alert"
import { Button } from "@/shared/ui/components/ui/button"
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/shared/ui/components/ui/collapsible"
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
import { gatewayErrorTextKey } from "@/shared/ui/lib/gateway-error-text"

import type { CloneFailure } from "../../application/ports/repository-locator"
import { parseCloneUrl } from "../../domain/clone-url"
import { useCloneForm } from "../hooks/use-clone-form"
import { toastGatewayError, useCloneRepository } from "../hooks/use-workspace"

interface CloneDialogProps {
  readonly open: boolean
  readonly onOpenChange: (open: boolean) => void
}

/**
 * Clones a repository from a URL into a folder, then opens it in a tab.
 * While git runs, the dialog says so and can be neither sent again nor
 * closed: the clone would go on unseen.
 */
export function CloneDialog({ open, onOpenChange }: CloneDialogProps) {
  const { t } = useTranslation("repositories")
  const clone = useCloneRepository(() => {
    onOpenChange(false)
  })
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && clone.isPending) {
          return
        }
        if (!next) {
          // The next opening starts without the last one's failure.
          clone.reset()
        }
        onOpenChange(next)
      }}
    >
      <DialogContent showCloseButton={false} className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t("clone.title")}</DialogTitle>
          <DialogDescription>{t("clone.description")}</DialogDescription>
        </DialogHeader>
        {/* Mounted with the dialog, so each opening starts blank. */}
        <CloneForm
          clone={clone}
          onCancel={() => {
            clone.reset()
            onOpenChange(false)
          }}
        />
      </DialogContent>
    </Dialog>
  )
}

interface CloneFormProps {
  readonly clone: ReturnType<typeof useCloneRepository>
  readonly onCancel: () => void
}

function CloneForm({ clone, onCancel }: CloneFormProps) {
  const { t } = useTranslation("repositories")
  const { repositories } = useContainer()
  const form = useCloneForm()
  const chooseParent = useMutation({
    mutationFn: () =>
      repositories.folders.choose("clone-destination", t("clone.pickerTitle")),
    onSuccess: (choice) => {
      if (choice.kind === "chosen") {
        form.setValue("parent", choice.folder, { shouldValidate: true })
      }
    },
    onError: toastGatewayError,
  })

  const { errors } = form.formState
  const running = clone.isPending
  const [parent, name] = useWatch({
    control: form.control,
    name: ["parent", "name"],
  })
  const failure = clone.data?.ok === false ? clone.data.error : null

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        void form.handleSubmit((request) => {
          clone.mutate(request)
        })(event)
      }}
    >
      <FieldSet disabled={running}>
        <FieldGroup>
          <Field data-invalid={errors.url !== undefined}>
            <FieldLabel htmlFor="clone-url">{t("clone.url")}</FieldLabel>
            <Input
              id="clone-url"
              autoComplete="off"
              spellCheck={false}
              placeholder="git@github.com:owner/repo.git"
              aria-invalid={errors.url !== undefined}
              {...form.register("url", {
                onChange: (event: { target: { value: string } }) => {
                  // The folder follows the URL until it is typed by hand.
                  if (!form.getFieldState("name").isDirty) {
                    const source = parseCloneUrl(event.target.value)
                    form.setValue(
                      "name",
                      source.ok ? source.value.folderName : ""
                    )
                  }
                },
              })}
            />
            <FieldError errors={[errors.url]} />
          </Field>
          <Field data-invalid={errors.parent !== undefined}>
            <FieldLabel htmlFor="clone-parent">{t("clone.parent")}</FieldLabel>
            <InputGroup>
              <InputGroupInput
                id="clone-parent"
                readOnly
                placeholder={t("clone.noParent")}
                aria-invalid={errors.parent !== undefined}
                {...form.register("parent")}
              />
              <InputGroupAddon align="inline-end">
                <InputGroupButton
                  disabled={chooseParent.isPending}
                  onClick={() => {
                    chooseParent.mutate()
                  }}
                >
                  {t("clone.chooseParent")}
                </InputGroupButton>
              </InputGroupAddon>
            </InputGroup>
            <FieldError errors={[errors.parent]} />
          </Field>
          <Field data-invalid={errors.name !== undefined}>
            <FieldLabel htmlFor="clone-name">{t("clone.name")}</FieldLabel>
            <Input
              id="clone-name"
              autoComplete="off"
              spellCheck={false}
              aria-invalid={errors.name !== undefined}
              {...form.register("name")}
            />
            {parent !== "" && name.trim() !== "" && (
              <FieldDescription className="break-all">
                {t("clone.destination", { path: `${parent}/${name.trim()}` })}
              </FieldDescription>
            )}
            <FieldError errors={[errors.name]} />
          </Field>
        </FieldGroup>
      </FieldSet>
      {running && (
        <p role="status" className="text-shimmer text-sm">
          {t("clone.running")}
        </p>
      )}
      {failure !== null && (
        <CloneProblem
          title={t(cloneFailureKey(failure.kind), {
            path: clone.variables?.destination ?? "",
          })}
          details={failure.details}
        />
      )}
      {clone.error !== null && (
        <CloneProblem
          title={t(gatewayErrorTextKey(clone.error.kind), { ns: "common" })}
          details={clone.error.details}
        />
      )}
      <DialogFooter>
        <Button
          type="button"
          variant="outline"
          disabled={running}
          onClick={onCancel}
        >
          {t("clone.cancel")}
        </Button>
        <Button type="submit" disabled={running}>
          {running && <Spinner aria-hidden />}
          {running ? t("clone.submitting") : t("clone.submit")}
        </Button>
      </DialogFooter>
    </form>
  )
}

function cloneFailureKey(kind: CloneFailure["kind"]) {
  switch (kind) {
    case "destination-exists":
      return "clone.failures.destinationExists"
    case "auth-failed":
      return "clone.failures.authFailed"
    case "network":
      return "clone.failures.network"
    case "invalid-url":
      return "clone.failures.invalidUrl"
    default:
      return assertNever(kind)
  }
}

interface CloneProblemProps {
  readonly title: string
  /** Git's own words, for whoever needs them. */
  readonly details: string | null
}

function CloneProblem({ title, details }: CloneProblemProps) {
  const { t } = useTranslation("repositories")
  return (
    <Alert variant="destructive">
      <CircleAlertIcon />
      <AlertTitle className="whitespace-normal">{title}</AlertTitle>
      {details !== null && (
        <AlertDescription>
          <Collapsible>
            <CollapsibleTrigger
              render={
                <Button
                  variant="ghost"
                  size="xs"
                  className="-ml-2 text-muted-foreground data-panel-open:[&>svg]:rotate-90"
                />
              }
            >
              <ChevronRightIcon className="transition-transform" />
              {t("clone.details")}
            </CollapsibleTrigger>
            <CollapsibleContent>
              <pre className="mt-1 max-h-40 overflow-auto rounded-md bg-muted p-2 font-mono text-xs whitespace-pre-wrap text-foreground">
                {details}
              </pre>
            </CollapsibleContent>
          </Collapsible>
        </AlertDescription>
      )}
    </Alert>
  )
}

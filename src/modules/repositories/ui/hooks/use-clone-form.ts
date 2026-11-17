import { zodResolver } from "@hookform/resolvers/zod"
import type { TFunction } from "i18next"
import { useForm, type UseFormReturn } from "react-hook-form"
import { useTranslation } from "react-i18next"
import { z } from "zod"

import { assertNever } from "@/shared/domain"

import type { CloneRequest } from "../../application/ports/repository-locator"
import {
  parseCloneUrl,
  parseFolderName,
  type CloneUrlError,
  type FolderNameError,
} from "../../domain/clone-url"
import { childFolder, parseFolderPath } from "../../domain/path"

export interface CloneFormValues {
  readonly url: string
  /** The folder that will hold the clone, as the picker gave it. */
  readonly parent: string
  /** The clone's own folder, inside `parent`. */
  readonly name: string
}

function urlMessage(
  t: TFunction<"repositories">,
  error: CloneUrlError
): string {
  switch (error) {
    case "empty":
      return t("clone.errors.urlEmpty")
    case "unsupported":
      return t("clone.errors.urlUnsupported")
    case "no-repository-name":
      return t("clone.errors.urlNoName")
    default:
      return assertNever(error)
  }
}

function nameMessage(
  t: TFunction<"repositories">,
  error: FolderNameError
): string {
  switch (error) {
    case "empty":
      return t("clone.errors.nameEmpty")
    case "has-separator":
      return t("clone.errors.nameSeparator")
    case "reserved":
      return t("clone.errors.nameReserved")
    default:
      return assertNever(error)
  }
}

/**
 * The form's rules are the domain's parsers; what it gives on submit is the
 * clone request they build, branded.
 */
function cloneFormSchema(t: TFunction<"repositories">) {
  return z
    .object({ url: z.string(), parent: z.string(), name: z.string() })
    .transform((values, context): CloneRequest => {
      const source = parseCloneUrl(values.url)
      if (!source.ok) {
        context.addIssue({
          code: "custom",
          path: ["url"],
          message: urlMessage(t, source.error),
        })
      }
      const parent = parseFolderPath(values.parent)
      if (parent === null) {
        context.addIssue({
          code: "custom",
          path: ["parent"],
          message: t("clone.errors.parentMissing"),
        })
      }
      const name = parseFolderName(values.name)
      if (!name.ok) {
        context.addIssue({
          code: "custom",
          path: ["name"],
          message: nameMessage(t, name.error),
        })
      }
      if (!source.ok || parent === null || !name.ok) {
        return z.NEVER
      }
      return {
        url: source.value.url,
        destination: childFolder(parent, name.value),
      }
    })
}

export function useCloneForm(): UseFormReturn<
  CloneFormValues,
  unknown,
  CloneRequest
> {
  const { t } = useTranslation("repositories")
  return useForm<CloneFormValues, unknown, CloneRequest>({
    resolver: zodResolver(cloneFormSchema(t)),
    defaultValues: { url: "", parent: "", name: "" },
  })
}

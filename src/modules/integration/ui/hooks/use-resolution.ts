import { useMutation } from "@tanstack/react-query"
import { useTranslation } from "react-i18next"

import { useContainer } from "@/composition/container-context"
import type { RepositoryPath } from "@/modules/repositories"
import { useReloadRepository } from "@/shared/ui/hooks/use-reload-repository"

import type { OngoingOperation } from "../../domain/operation"
import { toastFailure, toastGatewayError } from "../components/outcome-toasts"
import {
  showAbortOutcome,
  showContinueOutcome,
  showResolveOutcome,
} from "../components/resolution-text"

/** What of the operation in progress is being done now. */
export type Resolving =
  | { readonly kind: "mark-resolved"; readonly path: string }
  | { readonly kind: "continue" }
  | { readonly kind: "abort" }

/** The operation in progress in a repository, as it was when acted on. */
interface ResolutionTarget {
  readonly repository: RepositoryPath
  readonly operation: OngoingOperation
}

/** A file of a repository's work tree. */
interface WorkTreeFile {
  readonly repository: RepositoryPath
  readonly path: string
}

interface Resolution {
  /** Null while nothing runs; one at a time, as each moves the index. */
  readonly resolving: Resolving | null
  /** Marks it resolved, then calls `onSettled` once every view caught up. */
  readonly markResolved: (file: WorkTreeFile, onSettled: () => void) => void
  readonly continueOperation: (target: ResolutionTarget) => void
  /** Aborts, then calls `onSettled` however it went. */
  readonly abort: (target: ResolutionTarget, onSettled: () => void) => void
  readonly openInEditor: (file: WorkTreeFile) => void
}

/**
 * Seeing an operation stopped on conflicts through: files marked resolved,
 * then continued or aborted, each saying how it went in a toast and
 * reading the repository again in every module, the operation's status
 * with it. Opening a file in the editor changes nothing, so it runs
 * beside them.
 */
export function useResolution(): Resolution {
  const { t } = useTranslation("integration")
  const { integration } = useContainer()
  const reload = useReloadRepository()

  const marking = useMutation({
    mutationFn: ({ repository, path }: WorkTreeFile) =>
      integration.resolver.markResolved(repository, path),
    onSuccess: async (outcome, { path }) => {
      showResolveOutcome(outcome, path, t)
      await reload()
    },
    onError: toastGatewayError,
  })
  const continuing = useMutation({
    mutationFn: ({ repository }: ResolutionTarget) =>
      integration.resolver.continue(repository),
    onSuccess: async (outcome, { operation }) => {
      showContinueOutcome(outcome, operation, t)
      await reload()
    },
    onError: toastGatewayError,
  })
  const aborting = useMutation({
    mutationFn: ({ repository }: ResolutionTarget) =>
      integration.resolver.abort(repository),
    onSuccess: async (outcome, { operation }) => {
      showAbortOutcome(outcome, operation, t)
      await reload()
    },
    onError: toastGatewayError,
  })
  const opening = useMutation({
    mutationFn: ({ repository, path }: WorkTreeFile) =>
      integration.opener.open(repository, path),
    onError: (error, { path }) => {
      toastFailure(t("conflicts.openFailed", { path }), error.details)
    },
  })

  const resolving: Resolving | null = marking.isPending
    ? { kind: "mark-resolved", path: marking.variables.path }
    : continuing.isPending
      ? { kind: "continue" }
      : aborting.isPending
        ? { kind: "abort" }
        : null

  return {
    resolving,
    markResolved: (file, onSettled) => {
      if (resolving === null) {
        marking.mutate(file, { onSettled })
      }
    },
    continueOperation: (target) => {
      if (resolving === null) {
        continuing.mutate(target)
      }
    },
    abort: (target, onSettled) => {
      if (resolving === null) {
        aborting.mutate(target, { onSettled })
      }
    },
    openInEditor: (file) => {
      // A second click while the system opens it would open it twice.
      if (!opening.isPending) {
        opening.mutate(file)
      }
    },
  }
}

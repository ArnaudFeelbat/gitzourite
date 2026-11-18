import type { TFunction } from "i18next"
import { toast } from "sonner"

import { assertNever, type Result } from "@/shared/domain"

import {
  continueBlocker,
  type OngoingOperation,
  type OperationStatus,
} from "../../domain/operation"
import type {
  AbortFailure,
  ContinueFailure,
  IntegrationOutcome,
  ResolveFailure,
} from "../../domain/outcome"
import { operationName } from "./operation-text"
import { toastFailure } from "./outcome-toasts"

type Translate = TFunction<"integration">

/** "Cherry-pick in progress", or what idle unmerged files are. */
export function operationTitle(status: OperationStatus, t: Translate): string {
  switch (status.kind) {
    case "idle":
      return t("conflicts.idleTitle")
    case "in-progress":
      return t(`conflicts.title.${status.operation}`)
    default:
      return assertNever(status)
  }
}

/** How many files are unmerged, or what is left to do with none. */
export function conflictCountText(
  status: OperationStatus,
  t: Translate
): string {
  const count = status.conflicts.length
  if (count === 0 && status.kind === "in-progress") {
    return t("conflicts.noneLeft", {
      operation: operationName(status.operation),
    })
  }
  return t("conflicts.count", { count })
}

/**
 * Why Continue cannot run now, or null: an action on the operation still
 * running, or what `continueBlocker` says.
 */
export function continueBlockedText(
  status: OperationStatus,
  running: boolean,
  t: Translate
): string | null {
  if (running) {
    return t("resolve.running")
  }
  const blocker = continueBlocker(status)
  switch (blocker) {
    case null:
      return null
    case "no-operation":
      return t("resolve.noOperation")
    case "unmerged-files":
      return t("resolve.unmerged", { count: status.conflicts.length })
    default:
      return assertNever(blocker)
  }
}

/** Says in a toast how a continue went. */
export function showContinueOutcome(
  outcome: Result<IntegrationOutcome, ContinueFailure>,
  operation: OngoingOperation,
  t: Translate
): void {
  const name = operationName(operation)
  if (!outcome.ok) {
    toastFailure(
      continueFailureText(outcome.error, name, t),
      outcome.error.details
    )
    return
  }
  const { value } = outcome
  switch (value.kind) {
    case "done":
    case "up-to-date":
      toast.success(t("resolve.done", { operation: name }))
      return
    case "conflicted":
      toast.warning(
        t("resolve.conflicted", {
          operation: name,
          count: value.conflicts.length,
        })
      )
      return
    default:
      return assertNever(value)
  }
}

function continueFailureText(
  failure: ContinueFailure,
  operation: string,
  t: Translate
): string {
  switch (failure.kind) {
    case "no-operation":
      return t("resolve.noOperation")
    case "unmerged-files":
      return t("failure.unmergedFiles")
    case "nothing-to-commit":
      return t("resolve.nothingToCommit", { operation })
    case "hook-failed":
      return t("failure.hookFailed")
    default:
      return assertNever(failure)
  }
}

/** Says in a toast how an abort went. */
export function showAbortOutcome(
  outcome: Result<null, AbortFailure>,
  operation: OngoingOperation,
  t: Translate
): void {
  if (outcome.ok) {
    toast.success(t("resolve.aborted", { operation: operationName(operation) }))
    return
  }
  // The one way an abort fails: nothing was in progress.
  toastFailure(t("resolve.nothingToAbort"), outcome.error.details)
}

/** Says in a toast why a file could not be marked resolved; silent else. */
export function showResolveOutcome(
  outcome: Result<null, ResolveFailure>,
  path: string,
  t: Translate
): void {
  if (outcome.ok) {
    return
  }
  const { error } = outcome
  switch (error.kind) {
    case "no-operation":
    case "not-found":
      toastFailure(t("conflicts.notConflicted", { path }), error.details)
      return
    default:
      return assertNever(error)
  }
}

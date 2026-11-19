import { parseCommitSha, type CommitSha } from "@/modules/history"

import type { OperationStatus } from "../../domain/operation"
import type { IntegrationOutcome } from "../../domain/outcome"
import type { Rewritten } from "../../domain/rewriting"
import type { OperationStatusDto, OutcomeDto } from "./dto"

/** Rust described something the domain cannot hold. */
export class MalformedAnswer extends Error {
  override readonly name = "MalformedAnswer"
}

function sha(text: string): CommitSha {
  const parsed = parseCommitSha(text)
  if (parsed === null) {
    throw new MalformedAnswer(`Not a full commit id: ${text}`)
  }
  return parsed
}

/** Throws MalformedAnswer for a malformed sha. */
export function outcomeFromDto(dto: OutcomeDto): IntegrationOutcome {
  return dto.kind === "done" ? { kind: "done", head: sha(dto.head) } : dto
}

export function operationStatusFromDto(
  dto: OperationStatusDto
): OperationStatus {
  return dto.operation === "none"
    ? { kind: "idle", conflicts: dto.conflicts }
    : {
        kind: "in-progress",
        operation: dto.operation,
        conflicts: dto.conflicts,
      }
}

/** The tip a rewrite answers; throws MalformedAnswer for a malformed sha. */
export function rewrittenFromDto(head: string): Rewritten {
  return { head: sha(head) }
}

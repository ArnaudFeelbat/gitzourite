import { parseCommitSha, type CommitSha } from "@/modules/history"

import type { Committed, LastCommit } from "../../domain/commit"
import type { CommittedDto, LastCommitDto } from "./dto"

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
export function committedFromDto(dto: CommittedDto): Committed {
  return { sha: sha(dto.sha) }
}

/** Throws MalformedAnswer for a malformed sha. */
export function lastCommitFromDto(dto: LastCommitDto): LastCommit | null {
  return dto === null
    ? null
    : { sha: sha(dto.sha), message: dto.message, pushed: dto.pushed }
}

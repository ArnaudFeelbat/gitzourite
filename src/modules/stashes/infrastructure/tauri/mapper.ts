import { parseCommitSha, type CommitSha } from "@/modules/history"

import type { Stash, StashOutcome } from "../../domain/stash"
import type { AppliedDto, StashListDto } from "./dto"

/** An answer that parsed, but names what git would never have given. */
export class MalformedAnswer extends Error {
  override readonly name = "MalformedAnswer"
}

const MILLISECONDS_PER_SECOND = 1000

function sha(text: string): CommitSha {
  const parsed = parseCommitSha(text)
  if (parsed === null) {
    throw new MalformedAnswer(`Not a full commit id: ${text}`)
  }
  return parsed
}

/** Throws MalformedAnswer for a commit id git would never give. */
export function stashesFromDto(dto: StashListDto): readonly Stash[] {
  return dto.map(({ index, sha: id, base, message, date }) => ({
    index,
    sha: sha(id),
    base: sha(base),
    message,
    date: new Date(date * MILLISECONDS_PER_SECOND),
  }))
}

/** The conflicted files by path; how each conflicts shows in the conflicts flow. */
export function stashOutcomeFromDto(dto: AppliedDto): StashOutcome {
  return dto.kind === "applied"
    ? { kind: "applied" }
    : { kind: "conflicted", conflicts: dto.conflicts.map(({ path }) => path) }
}

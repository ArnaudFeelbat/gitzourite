import { parseCommitSha, type CommitSha } from "@/modules/history"
import { assertNever } from "@/shared/domain"

import type {
  BranchList,
  LocalBranch,
  RemoteBranch,
  Upstream,
} from "../../domain/branch"
import { parseBranchName, type BranchName } from "../../domain/branch-name"
import type { BranchUpdate, CheckedOut, Pushed } from "../../domain/operations"
import type { BranchListDto, CheckedOutDto, PushedDto } from "./dto"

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

function branchName(text: string): BranchName {
  const parsed = parseBranchName(text)
  if (parsed === null) {
    throw new MalformedAnswer(`Not a branch name: ${text}`)
  }
  return parsed
}

function upstreamFromDto(
  dto: NonNullable<BranchListDto["local"][number]["upstream"]>
): Upstream {
  return {
    remote: dto.remote,
    name: branchName(dto.name),
    state: dto.gone
      ? { kind: "gone" }
      : { kind: "tracking", ahead: dto.ahead, behind: dto.behind },
  }
}

export function branchListFromDto(dto: BranchListDto): BranchList {
  return {
    local: dto.local.map((branch): LocalBranch => ({
      name: branchName(branch.name),
      tip: sha(branch.tip),
      isHead: branch.head,
      upstream:
        branch.upstream === null ? null : upstreamFromDto(branch.upstream),
    })),
    remote: dto.remote.map((branch): RemoteBranch => ({
      remote: branch.remote,
      name: branchName(branch.name),
      tip: sha(branch.tip),
    })),
  }
}

function branchUpdateFromDto(dto: CheckedOutDto["update"]): BranchUpdate {
  switch (dto.kind) {
    case "unchanged":
    case "diverged":
    case "fast-forward-refused":
      return dto
    case "fast-forwarded":
      return { ...dto, from: sha(dto.from), to: sha(dto.to) }
    default:
      return assertNever(dto)
  }
}

export function checkedOutFromDto(dto: CheckedOutDto): CheckedOut {
  return {
    branch: branchName(dto.branch),
    created: dto.created,
    update: branchUpdateFromDto(dto.update),
  }
}

/** Throws MalformedAnswer for what is not a full commit id. */
export function commitShaFromDto(dto: string): CommitSha {
  return sha(dto)
}

export function pushedFromDto(dto: PushedDto): Pushed {
  return {
    remote: dto.remote,
    branch: branchName(dto.branch),
    upstreamSet: dto.upstreamSet,
  }
}

import type { RepositoryPath } from "@/modules/repositories"
import { fail, succeed, type Result } from "@/shared/domain"
import {
  gatewayErrorOf,
  invokeCommand,
  type CommandFailure,
} from "@/shared/infrastructure/tauri-invoke"

import type { Committer } from "../../application/ports/committer"
import type {
  CommitFailure,
  CommitRequest,
  Committed,
  LastCommit,
} from "../../domain/commit"
import { askRust, toDomain } from "./answer"
import { committedDto, lastCommitDto } from "./dto"
import { committedFromDto, lastCommitFromDto } from "./mapper"

/** Commits through src-tauri/src/commands.rs. */
export class TauriCommitter implements Committer {
  async commit(
    repository: RepositoryPath,
    { message, amend }: CommitRequest
  ): Promise<Result<Committed, CommitFailure>> {
    const outcome = await invokeCommand(
      "commit_changes",
      {
        path: repository,
        message: {
          summary: message.summary,
          description: message.description === "" ? null : message.description,
        },
        amend,
      },
      committedDto
    )
    return outcome.ok
      ? succeed(toDomain(outcome.value, committedFromDto))
      : fail(commitFailureOf(outcome.error))
  }

  lastCommit(repository: RepositoryPath): Promise<LastCommit | null> {
    return askRust(
      "last_commit",
      { path: repository },
      lastCommitDto,
      lastCommitFromDto
    )
  }
}

/** The refusals a commit expects; any other failure is a GatewayError. */
function commitFailureOf(failure: CommandFailure): CommitFailure {
  switch (failure.kind) {
    case "nothing-to-commit":
    case "nothing-to-amend":
    case "unmerged-files":
      return { kind: failure.kind }
    case "hook-failed":
    case "identity-unknown":
      return { kind: failure.kind, details: failure.details }
    default:
      throw gatewayErrorOf(failure)
  }
}

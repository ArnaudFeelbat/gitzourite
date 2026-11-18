import type { RepositoryPath } from "@/modules/repositories"
import { assertNever, fail, succeed, type Result } from "@/shared/domain"
import { invokeCommand } from "@/shared/infrastructure/tauri-invoke"

import type { Merger } from "../../application/ports/merger"
import type { MergeMode, MergePreview, MergeSource } from "../../domain/merge"
import type { IntegrationOutcome, MergeFailure } from "../../domain/outcome"
import { askRust, refusalOf, toDomain } from "./answer"
import { mergePreviewDto, outcomeDto } from "./dto"
import { outcomeFromDto } from "./mapper"

/** The refusals a merge expects; any other failure is a GatewayError. */
const MERGE_REFUSALS = [
  "would-overwrite",
  "not-fast-forward",
  "nothing-to-commit",
  "hook-failed",
  "operation-in-progress",
  "unmerged-files",
] as const

/** Merges through src-tauri/src/commands.rs. */
export class TauriMerger implements Merger {
  preview(
    repository: RepositoryPath,
    source: MergeSource
  ): Promise<MergePreview> {
    return askRust(
      "merge_preview",
      { path: repository, source },
      mergePreviewDto,
      (preview) => preview
    )
  }

  async merge(
    repository: RepositoryPath,
    source: MergeSource,
    mode: MergeMode
  ): Promise<Result<IntegrationOutcome, MergeFailure>> {
    const outcome = await invokeCommand(
      "merge_branch",
      { path: repository, source, mode: modeArgument(mode) },
      outcomeDto
    )
    return outcome.ok
      ? succeed(toDomain(outcome.value, outcomeFromDto))
      : fail(refusalOf(outcome.error, MERGE_REFUSALS))
  }
}

/** `MergeMode` as src-tauri/src/git/merging.rs reads it. */
function modeArgument(mode: MergeMode) {
  switch (mode.kind) {
    case "merge-commit":
    case "fast-forward":
      return { kind: mode.kind }
    case "squash":
      return {
        kind: "squash",
        message: {
          summary: mode.message.summary,
          description: mode.message.description,
        },
      }
    default:
      return assertNever(mode)
  }
}

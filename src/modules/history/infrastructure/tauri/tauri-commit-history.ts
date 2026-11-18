import type { RepositoryPath } from "@/modules/repositories"

import type { CommitHistory } from "../../application/ports/commit-history"
import type { HistoryPage, HistoryQuery } from "../../domain/history-query"
import type { RepositoryRefs } from "../../domain/refs"
import { askRust } from "./answer"
import { historyPageDto, repositoryRefsDto } from "./dto"
import { historyPageFromDto, refsFromDto } from "./mapper"

/** Reads the history through the commands of src-tauri/src/commands.rs. */
export class TauriCommitHistory implements CommitHistory {
  page(
    repository: RepositoryPath,
    { remotes, tags, text }: HistoryQuery,
    skip: number
  ): Promise<HistoryPage> {
    return askRust(
      "history_page",
      { path: repository, filter: { remotes, tags, text }, skip },
      historyPageDto,
      historyPageFromDto
    )
  }

  refs(repository: RepositoryPath): Promise<RepositoryRefs> {
    return askRust(
      "history_refs",
      { path: repository },
      repositoryRefsDto,
      refsFromDto
    )
  }
}

import type { RepositoryPath } from "@/modules/repositories"
import {
  gatewayErrorOf,
  invokeCommand,
} from "@/shared/infrastructure/tauri-invoke"

import type { BranchCatalog } from "../../application/ports/branch-catalog"
import type { BranchList } from "../../domain/branch"
import { toDomain } from "./answer"
import { branchListDto } from "./dto"
import { branchListFromDto } from "./mapper"

/** Reads the branches through src-tauri/src/commands.rs. */
export class TauriBranchCatalog implements BranchCatalog {
  async list(repository: RepositoryPath): Promise<BranchList> {
    const outcome = await invokeCommand(
      "list_branches",
      { path: repository },
      branchListDto
    )
    if (!outcome.ok) {
      throw gatewayErrorOf(outcome.error)
    }
    return toDomain(outcome.value, branchListFromDto)
  }
}

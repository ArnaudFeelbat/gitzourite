import type { RepositoryPath } from "@/modules/repositories"
import { GatewayError } from "@/shared/application"
import {
  gatewayErrorOf,
  invokeCommand,
} from "@/shared/infrastructure/tauri-invoke"

import type { TagCatalog } from "../../application/ports/tag-catalog"
import type { Tag } from "../../domain/tag"
import { tagListDto } from "./dto"
import { MalformedAnswer, tagsFromDto } from "./mapper"

/** Reads the tags through src-tauri/src/commands.rs. */
export class TauriTagCatalog implements TagCatalog {
  async list(repository: RepositoryPath): Promise<readonly Tag[]> {
    const outcome = await invokeCommand(
      "list_tags",
      { path: repository },
      tagListDto
    )
    if (!outcome.ok) {
      throw gatewayErrorOf(outcome.error)
    }
    try {
      return tagsFromDto(outcome.value)
    } catch (cause: unknown) {
      if (cause instanceof MalformedAnswer) {
        throw new GatewayError("invalid-response", { cause })
      }
      throw cause
    }
  }
}

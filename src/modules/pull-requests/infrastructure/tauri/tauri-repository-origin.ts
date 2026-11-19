import type { RepositoryPath } from "@/modules/repositories"
import {
  gatewayErrorOf,
  invokeCommand,
} from "@/shared/infrastructure/tauri-invoke"

import type { RepositoryOrigin } from "../../application/ports/repository-origin"
import {
  remoteOriginOf,
  type RemoteOrigin,
} from "../../domain/github-repository"
import { originUrlDto } from "./dto"

/** Reads `origin`'s URL through src-tauri/src/commands.rs. */
export class TauriRepositoryOrigin implements RepositoryOrigin {
  async originOf(repository: RepositoryPath): Promise<RemoteOrigin> {
    const outcome = await invokeCommand(
      "origin_url",
      { path: repository },
      originUrlDto
    )
    if (!outcome.ok) {
      throw gatewayErrorOf(outcome.error)
    }
    return remoteOriginOf(outcome.value)
  }
}

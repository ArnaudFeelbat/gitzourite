import { parseCommitSha } from "@/modules/history"

import { parseTagName, type Tag } from "../../domain/tag"
import type { TagListDto } from "./dto"

/** An answer that parsed, but names what git would never have given. */
export class MalformedAnswer extends Error {
  override readonly name = "MalformedAnswer"
}

/** Throws MalformedAnswer for a name or a commit id git would refuse. */
export function tagsFromDto(dto: TagListDto): readonly Tag[] {
  return dto.map(({ name, target }) => {
    const parsedName = parseTagName(name)
    if (parsedName === null) {
      throw new MalformedAnswer(`Not a tag name: ${name}`)
    }
    const parsedTarget = parseCommitSha(target)
    if (parsedTarget === null) {
      throw new MalformedAnswer(`Not a full commit id: ${target}`)
    }
    return { name: parsedName, target: parsedTarget }
  })
}

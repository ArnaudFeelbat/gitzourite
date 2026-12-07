import { parseTagName, type TagName } from "@/modules/tags/domain/tag"

/** A tag name a test knows is valid. */
export function tag(text: string): TagName {
  const name = parseTagName(text)
  if (name === null) throw new Error(`fixture: ${text}`)
  return name
}

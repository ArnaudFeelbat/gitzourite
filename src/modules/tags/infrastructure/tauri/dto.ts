import { z } from "zod"

/** `Tag` in src-tauri/src/git/tags.rs. */
const tagDto = z.object({
  name: z.string(),
  target: z.string(),
})

/** What `list_tags` answers. */
export const tagListDto = z.array(tagDto)

export type TagListDto = z.infer<typeof tagListDto>

/** What `delete_tag` answers: nothing. */
export const nothingDto = z.null()

import { describe, expect, it } from "vitest"

import type { FolderPicker } from "./folder-picker"

/**
 * What every FolderPicker must do. The fixture builds a picker the person
 * answers with `answer`: a folder, or null for cancelling.
 */
export function describeFolderPickerContract(
  createPicker: (answer: string | null) => FolderPicker
): void {
  describe("FolderPicker contract", () => {
    it("returns the folder the person chose", async () => {
      const picker = createPicker("/Users/vous/Projets")

      expect(await picker.choose("open-repository", "Ouvrir")).toEqual({
        kind: "chosen",
        folder: "/Users/vous/Projets",
      })
    })

    it("says when the person cancelled", async () => {
      const picker = createPicker(null)

      expect(await picker.choose("clone-destination", "Cloner")).toEqual({
        kind: "cancelled",
      })
    })
  })
}

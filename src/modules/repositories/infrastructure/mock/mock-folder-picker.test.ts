import { describe, expect, it } from "vitest"

import { describeFolderPickerContract } from "../../application/ports/folder-picker.contract"
import { parseFolderPath } from "../../domain/path"
import { MOCK_FOLDER_CHOICES } from "./mock-machine"
import { MockFolderPicker } from "./mock-folder-picker"

describeFolderPickerContract((answer) => {
  const folder = answer === null ? null : parseFolderPath(answer)
  return new MockFolderPicker({
    "open-repository": [folder],
    "clone-destination": [folder],
    "worktree-destination": [folder],
  })
})

describe("MockFolderPicker", () => {
  it("answers each purpose in turn, then starts over", async () => {
    const picker = new MockFolderPicker(MOCK_FOLDER_CHOICES)
    const choices = MOCK_FOLDER_CHOICES["open-repository"]

    const answers = []
    for (let asked = 0; asked <= choices.length; asked++) {
      answers.push(await picker.choose("open-repository"))
    }

    expect(answers.at(0)).toEqual({ kind: "chosen", folder: choices[0] })
    expect(answers.at(-1)).toEqual(answers.at(0))
    expect(await picker.choose("clone-destination")).toEqual({
      kind: "chosen",
      folder: MOCK_FOLDER_CHOICES["clone-destination"][0],
    })
  })
})

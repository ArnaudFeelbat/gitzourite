import { clearMocks, mockIPC } from "@tauri-apps/api/mocks"
import { afterEach, describe, expect, it } from "vitest"

import { tauriRejection } from "@/test/tauri-ipc"

import { describeFolderPickerContract } from "../../application/ports/folder-picker.contract"
import { TauriFolderPicker } from "./tauri-folder-picker"

/** Answers the dialog plugin's `open` with `answer`, recording each call. */
function dialogAnswers(answer: unknown): unknown[] {
  const calls: unknown[] = []
  mockIPC((command, args) => {
    calls.push({ command, args })
    return answer
  })
  return calls
}

afterEach(() => {
  clearMocks()
})

describeFolderPickerContract((answer) => {
  dialogAnswers(answer)
  return new TauriFolderPicker()
})

describe("TauriFolderPicker", () => {
  it("asks for one folder, with the title it is given", async () => {
    const calls = dialogAnswers("/Users/vous/Projets")

    await new TauriFolderPicker().choose("open-repository", "Ouvrir un dépôt")

    expect(calls).toEqual([
      {
        command: "plugin:dialog|open",
        args: {
          options: {
            directory: true,
            multiple: false,
            title: "Ouvrir un dépôt",
          },
        },
      },
    ])
  })

  it("starts where the last choice for the same purpose was", async () => {
    const calls = dialogAnswers("/Users/vous/Projets")
    const picker = new TauriFolderPicker()

    await picker.choose("clone-destination", "Cloner")
    await picker.choose("clone-destination", "Cloner")
    await picker.choose("open-repository", "Ouvrir")

    expect(calls).toMatchObject([
      { args: { options: { title: "Cloner" } } },
      { args: { options: { defaultPath: "/Users/vous/Projets" } } },
      { args: { options: { title: "Ouvrir" } } },
    ])
    expect(calls[2]).not.toHaveProperty("args.options.defaultPath")
  })

  it("throws invalid-response for an answer that is not a path", async () => {
    dialogAnswers(["/a", "/b"])

    await expect(
      new TauriFolderPicker().choose("open-repository", "Ouvrir")
    ).rejects.toMatchObject({ name: "GatewayError", kind: "invalid-response" })
  })

  it("throws invalid-response for a relative path", async () => {
    dialogAnswers("Projets")

    await expect(
      new TauriFolderPicker().choose("open-repository", "Ouvrir")
    ).rejects.toMatchObject({ kind: "invalid-response" })
  })

  it("throws unavailable when the dialog cannot open", async () => {
    mockIPC(() => tauriRejection("dialog.open not allowed"))

    await expect(
      new TauriFolderPicker().choose("open-repository", "Ouvrir")
    ).rejects.toMatchObject({ kind: "unavailable" })
  })
})

import type {
  FolderChoice,
  FolderPicker,
  FolderPurpose,
} from "../../application/ports/folder-picker"
import type { FolderPath } from "../../domain/path"

/** A choice of the person: a folder, or null for cancelling. */
export type MockFolderAnswer = FolderPath | null

/**
 * Answers each purpose with its answers in turn, starting over after the
 * last, as if the person picked them.
 */
export class MockFolderPicker implements FolderPicker {
  readonly #answers: Readonly<
    Record<FolderPurpose, readonly MockFolderAnswer[]>
  >
  readonly #asked = new Map<FolderPurpose, number>()

  constructor(
    answers: Readonly<Record<FolderPurpose, readonly MockFolderAnswer[]>>
  ) {
    this.#answers = answers
  }

  choose(purpose: FolderPurpose): Promise<FolderChoice> {
    const asked = this.#asked.get(purpose) ?? 0
    this.#asked.set(purpose, asked + 1)
    const answers = this.#answers[purpose]
    const answer = answers[asked % answers.length] ?? null
    return Promise.resolve(
      answer === null
        ? { kind: "cancelled" }
        : { kind: "chosen", folder: answer }
    )
  }
}

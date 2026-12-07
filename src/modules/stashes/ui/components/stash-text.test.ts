import i18n from "i18next"
import { describe, expect, it } from "vitest"

import { outcomeText, pushFailureText, stashFailureText } from "./stash-text"

const t = i18n.getFixedT("fr", "stashes")

describe("the stash operations' texts", () => {
  it("names every conflicted file, in the reader's language", () => {
    expect(
      outcomeText(
        "pop",
        { kind: "conflicted", conflicts: ["a.ts", "b.ts", "c.ts"] },
        "stash@{2}",
        t,
        "fr"
      )
    ).toEqual({
      level: "warning",
      message:
        "stash@{2} appliqué avec 3 conflits, dans a.ts, b.ts et c.ts : résolvez-les dans votre éditeur. Le stash est gardé.",
    })
  })

  it("says a pop went through, and an apply kept the stash", () => {
    expect(
      outcomeText("pop", { kind: "applied" }, "stash@{0}", t, "fr").message
    ).toBe("stash@{0} appliqué puis supprimé.")
    expect(
      outcomeText("apply", { kind: "applied" }, "stash@{0}", t, "fr").message
    ).toBe("stash@{0} appliqué ; le stash est gardé.")
  })

  it("keeps git's words for a refusal that has some", () => {
    expect(
      stashFailureText(
        { kind: "would-overwrite", details: "error: a.ts" },
        "stash@{0}",
        t
      ).details
    ).toBe("error: a.ts")
    expect(
      pushFailureText({ kind: "nothing-to-stash", details: null }, t)
    ).toEqual({
      message:
        "Rien à mettre de côté : le working copy n’a aucune modification.",
      details: null,
    })
  })
})

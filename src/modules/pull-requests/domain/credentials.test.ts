import { describe, expect, it } from "vitest"

import { parseGitHubToken } from "./credentials"

describe("parseGitHubToken", () => {
  it("accepts a token as GitHub issues one", () => {
    expect(parseGitHubToken("ghp_abcDEF123")).toBe("ghp_abcDEF123")
  })

  it("trims what copying brings along", () => {
    expect(parseGitHubToken("  github_pat_11AB_x\n")).toBe("github_pat_11AB_x")
  })

  it.each([
    ["empty", ""],
    ["blank", " \n "],
    ["holding a space", "ghp_abc def"],
    ["holding a tab", "ghp_abc\tdef"],
    ["holding a no-break space", "ghp_abc\u00a0def"],
    ["holding a control character", "ghp_abc\u0007def"],
    ["holding DEL", "ghp_abc\u007fdef"],
  ])("refuses a token %s", (_, text) => {
    expect(parseGitHubToken(text)).toBeNull()
  })
})

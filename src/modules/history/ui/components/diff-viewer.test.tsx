import { render, screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import { giveElementsASize } from "@/test/history"

import type { FileDiff } from "../../domain/file-diff"
import { DiffViewer } from "./diff-viewer"

const DIFF: FileDiff = {
  kind: "text",
  truncated: false,
  hunks: [
    {
      header: "@@ -1,2 +1,2 @@ main",
      lines: [
        {
          kind: "context",
          content: "const a = 1",
          oldNumber: 1,
          newNumber: 1,
          noNewline: false,
        },
        {
          kind: "deletion",
          content: "const b = 2",
          oldNumber: 2,
          newNumber: null,
          noNewline: true,
        },
        {
          kind: "addition",
          content: "const b = 3",
          oldNumber: null,
          newNumber: 2,
          noNewline: true,
        },
      ],
    },
  ],
}

describe("DiffViewer", () => {
  it("numbers each line on its sides, and marks the change", () => {
    giveElementsASize()
    render(<DiffViewer diff={DIFF} path="src/a.ts" />)

    const region = screen.getByRole("region", { name: "Diff de src/a.ts" })
    expect(region).toHaveTextContent("@@ -1,2 +1,2 @@ main")
    expect(screen.getByText("const b = 2").parentElement).toHaveTextContent(
      /ancienne ligne 2.*Supprimée/
    )
    expect(screen.getByText("const b = 3").parentElement).toHaveTextContent(
      "nouvelle ligne 2"
    )
    expect(
      screen.getAllByText("Pas de retour à la ligne en fin de fichier")
    ).toHaveLength(2)
  })
})

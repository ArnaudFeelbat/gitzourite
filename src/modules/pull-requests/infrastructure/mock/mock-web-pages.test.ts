import { describe, expect, it } from "vitest"

import { instantClock } from "@/shared/infrastructure/mock/mock-clock"

import { describeWebPagesContract } from "../../application/ports/web-pages.contract"
import { MockWebPages } from "./mock-web-pages"

describeWebPagesContract(() => {
  const pages = new MockWebPages(instantClock)
  return { pages, opened: () => pages.opened }
})

describe("MockWebPages", () => {
  it("hands each opened page to its viewer", async () => {
    const viewed: string[] = []
    const pages = new MockWebPages(instantClock, (url) => {
      viewed.push(url)
    })

    await pages.open("https://ci.example.com/build")

    expect(viewed).toEqual(["https://ci.example.com/build"])
  })

  it("shows a refused page to nobody", async () => {
    const viewed: string[] = []
    const pages = new MockWebPages(instantClock, (url) => {
      viewed.push(url)
    })

    await expect(pages.open(" https://ci.example.com")).rejects.toMatchObject({
      kind: "rejected",
    })
    expect(viewed).toEqual([])
  })
})

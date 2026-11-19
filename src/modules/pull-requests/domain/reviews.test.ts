import { describe, expect, it } from "vitest"

import {
  reviewerStatuses,
  rollUpReviews,
  type Review,
  type Reviewer,
  type ReviewerStatus,
  type ReviewState,
} from "./reviews"

function review(reviewer: string, state: ReviewState, minute: number): Review {
  return {
    reviewer,
    state,
    submittedAt: new Date(Date.UTC(2026, 2, 2, 10, minute)),
  }
}

function user(name: string): Reviewer {
  return { kind: "user", name }
}

function status(
  name: string,
  verdict: ReviewerStatus["verdict"]
): ReviewerStatus {
  return { reviewer: user(name), verdict }
}

describe("reviewerStatuses", () => {
  it("is empty without a review or a request", () => {
    expect(reviewerStatuses([], [])).toEqual([])
  })

  it("keeps the latest decisive review", () => {
    expect(
      reviewerStatuses(
        [review("ada", "changes-requested", 1), review("ada", "approved", 2)],
        []
      )
    ).toEqual([status("ada", "approved")])
  })

  it("reads the reviews in time order, whatever order they come in", () => {
    expect(
      reviewerStatuses(
        [review("ada", "approved", 5), review("ada", "changes-requested", 1)],
        []
      )
    ).toEqual([status("ada", "approved")])
  })

  it("still approves after a comment that follows the approval", () => {
    expect(
      reviewerStatuses(
        [review("ada", "approved", 1), review("ada", "commented", 2)],
        []
      )
    ).toEqual([status("ada", "approved")])
  })

  it("shows a comment when nothing decisive came before", () => {
    expect(reviewerStatuses([review("ada", "commented", 1)], [])).toEqual([
      status("ada", "commented"),
    ])
  })

  it("lets a dismissal replace an approval", () => {
    expect(
      reviewerStatuses(
        [review("ada", "approved", 1), review("ada", "dismissed", 2)],
        []
      )
    ).toEqual([status("ada", "dismissed")])
  })

  it("makes a reviewer asked again pending, whatever they said before", () => {
    expect(
      reviewerStatuses([review("ada", "changes-requested", 1)], [user("ada")])
    ).toEqual([status("ada", "pending")])
  })

  it("lists teams asked to review as pending", () => {
    const team: Reviewer = { kind: "team", name: "Design" }

    expect(reviewerStatuses([], [team])).toEqual([
      { reviewer: team, verdict: "pending" },
    ])
  })

  it("never takes a team for the user of the same name", () => {
    const team: Reviewer = { kind: "team", name: "ada" }

    expect(reviewerStatuses([review("ada", "approved", 1)], [team])).toEqual([
      status("ada", "approved"),
      { reviewer: team, verdict: "pending" },
    ])
  })

  it("lists those who answered in the order they first did, then those asked", () => {
    expect(
      reviewerStatuses(
        [
          review("lea", "commented", 3),
          review("ada", "approved", 1),
          review("lea", "approved", 4),
        ],
        [user("noah")]
      )
    ).toEqual([
      status("ada", "approved"),
      status("lea", "approved"),
      status("noah", "pending"),
    ])
  })
})

describe("rollUpReviews", () => {
  it("is none without a reviewer", () => {
    expect(rollUpReviews([])).toBe("none")
  })

  it("lets changes requested outweigh approvals", () => {
    expect(
      rollUpReviews([
        status("ada", "approved"),
        status("lea", "changes-requested"),
      ])
    ).toBe("changes-requested")
  })

  it("lets approvals outweigh reviews still awaited", () => {
    expect(
      rollUpReviews([status("ada", "approved"), status("lea", "pending")])
    ).toBe("approved")
  })

  it("is pending while only awaited reviews remain", () => {
    expect(
      rollUpReviews([status("ada", "commented"), status("lea", "pending")])
    ).toBe("pending")
  })

  it("counts comments and dismissals as nothing", () => {
    expect(
      rollUpReviews([status("ada", "commented"), status("lea", "dismissed")])
    ).toBe("none")
  })
})

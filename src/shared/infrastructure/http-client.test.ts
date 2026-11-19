import { describe, expect, it } from "vitest"
import { z } from "zod"

import {
  failureMessageOf,
  gatewayErrorOfResponse,
  HttpClient,
  isSuccess,
  parseBody,
  successBody,
  type Fetch,
  type HttpResponse,
} from "./http-client"

const SECRET = "ghp_secretToken"

interface SentRequest {
  readonly url: string
  readonly init: RequestInit
}

/** A fetch that answers `response` and records what it was sent. */
function answering(response: () => Response): {
  readonly fetch: Fetch
  readonly sent: SentRequest[]
} {
  const sent: SentRequest[] = []
  return {
    sent,
    fetch: (url, init) => {
      sent.push({ url, init })
      return Promise.resolve(response())
    },
  }
}

function json(
  body: unknown,
  status = 200,
  headers: Readonly<Record<string, string>> = {}
) {
  return () =>
    new Response(JSON.stringify(body), {
      status,
      headers: { "Content-Type": "application/json", ...headers },
    })
}

function client(fetch: Fetch): HttpClient {
  return new HttpClient("https://api.example.com", {
    headers: { Authorization: `Bearer ${SECRET}`, Accept: "application/json" },
    fetch,
  })
}

function response(
  status: number,
  body: unknown = null,
  headers: HeadersInit = {}
): HttpResponse {
  return { status, headers: new Headers(headers), body }
}

describe("HttpClient", () => {
  it("sends the request with the client's headers and its own", async () => {
    const { fetch, sent } = answering(json({ id: 1 }))

    const answer = await client(fetch).send({
      method: "GET",
      target: "/repos/octo/hello?per_page=100",
      headers: { "X-Api-Version": "2022-11-28" },
    })

    expect(answer).toMatchObject({ status: 200, body: { id: 1 } })
    expect(sent).toEqual([
      {
        url: "https://api.example.com/repos/octo/hello?per_page=100",
        init: {
          method: "GET",
          headers: {
            Authorization: `Bearer ${SECRET}`,
            Accept: "application/json",
            "X-Api-Version": "2022-11-28",
          },
        },
      },
    ])
  })

  it("sends a body as JSON", async () => {
    const { fetch, sent } = answering(json({ merged: true }))

    await client(fetch).send({
      method: "PUT",
      target: "/merge",
      body: { sha: "abc" },
    })

    expect(sent[0]?.init).toMatchObject({
      method: "PUT",
      body: '{"sha":"abc"}',
      headers: { "Content-Type": "application/json" },
    })
  })

  it("follows a full URL on its own origin, as a Link header gives", async () => {
    const { fetch, sent } = answering(json([]))

    await client(fetch).send({
      method: "GET",
      target: "https://api.example.com/repos?page=2",
    })

    expect(sent[0]?.url).toBe("https://api.example.com/repos?page=2")
  })

  it("never sends the credentials to another origin", async () => {
    const { fetch, sent } = answering(json([]))

    await expect(
      client(fetch).send({ method: "GET", target: "https://evil.test/x" })
    ).rejects.toMatchObject({ name: "GatewayError", kind: "invalid-response" })
    expect(sent).toEqual([])
  })

  it("reads an empty body as null", async () => {
    const { fetch } = answering(() => new Response(null, { status: 204 }))

    expect(
      await client(fetch).send({ method: "DELETE", target: "/ref" })
    ).toMatchObject({ status: 204, body: null })
  })

  it("answers whatever the status, for the caller to read", async () => {
    const { fetch } = answering(json({ message: "Not Found" }, 404))

    expect(
      await client(fetch).send({ method: "GET", target: "/x" })
    ).toMatchObject({ status: 404, body: { message: "Not Found" } })
  })

  it("throws unavailable when nothing answers, without the request", async () => {
    const offline: Fetch = () =>
      Promise.reject(new TypeError("Failed to fetch"))

    const failure: unknown = await client(offline)
      .send({ method: "GET", target: "/x" })
      .catch((error: unknown) => error)

    expect(failure).toMatchObject({ name: "GatewayError", kind: "unavailable" })
    expect(JSON.stringify(failure)).not.toContain(SECRET)
    expect(String(failure)).not.toContain(SECRET)
  })

  it("throws invalid-response for a body that is not JSON", async () => {
    const { fetch } = answering(() => new Response("<html>", { status: 200 }))

    await expect(
      client(fetch).send({ method: "GET", target: "/x" })
    ).rejects.toMatchObject({ kind: "invalid-response" })
  })
})

describe("isSuccess", () => {
  it.each([
    [200, true],
    [204, true],
    [299, true],
    [304, false],
    [404, false],
  ])("reads %d as success: %s", (status, expected) => {
    expect(isSuccess(response(status))).toBe(expected)
  })
})

describe("parseBody", () => {
  const schema = z.object({ id: z.number() })

  it("parses the body", () => {
    expect(parseBody(response(200, { id: 1 }), schema)).toEqual({ id: 1 })
  })

  it("throws invalid-response for a body that does not fit", () => {
    expect(() => parseBody(response(200, { id: "1" }), schema)).toThrow(
      expect.objectContaining({ kind: "invalid-response" }) as Error
    )
  })
})

describe("successBody", () => {
  const schema = z.object({ id: z.number() })

  it("parses a successful answer", () => {
    expect(successBody(response(200, { id: 1 }), schema)).toEqual({ id: 1 })
  })

  it("throws the failure's GatewayError for any other", () => {
    expect(() =>
      successBody(response(404, { message: "Not Found" }), schema)
    ).toThrow(expect.objectContaining({ kind: "not-found" }) as Error)
  })
})

describe("failureMessageOf", () => {
  it("reads the message the other side gave", () => {
    expect(failureMessageOf(response(405, { message: "Nope" }))).toBe("Nope")
  })

  it("is null without one", () => {
    expect(failureMessageOf(response(500, null))).toBeNull()
  })
})

describe("gatewayErrorOfResponse", () => {
  it.each([
    [401, {}, "unauthorized"],
    [403, {}, "unauthorized"],
    [403, { "x-ratelimit-remaining": "0" }, "rate-limited"],
    [403, { "retry-after": "60" }, "rate-limited"],
    [429, {}, "rate-limited"],
    [404, {}, "not-found"],
    [409, {}, "conflict"],
    [405, {}, "rejected"],
    [422, {}, "rejected"],
    [500, {}, "unavailable"],
    [503, {}, "unavailable"],
  ] as const)("turns %d %j into %s", (status, headers, kind) => {
    expect(gatewayErrorOfResponse(response(status, null, headers)).kind).toBe(
      kind
    )
  })

  it("keeps the other side's message as the details", () => {
    expect(
      gatewayErrorOfResponse(response(422, { message: "Validation Failed" }))
        .details
    ).toBe("Validation Failed")
  })
})

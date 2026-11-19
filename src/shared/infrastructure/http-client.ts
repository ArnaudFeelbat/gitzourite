import { z } from "zod"

import { GatewayError, type GatewayErrorKind } from "@/shared/application"

/** `fetch`, injectable so a test answers without a network. */
export type Fetch = (url: string, init: RequestInit) => Promise<Response>

export type HttpMethod = "GET" | "PUT" | "DELETE"

export interface HttpRequest {
  readonly method: HttpMethod
  /** A path on the client's origin, or a full URL on it, as a Link header gives. */
  readonly target: string
  readonly headers?: Readonly<Record<string, string>>
  /** Sent as JSON. */
  readonly body?: unknown
}

/** An answer, whatever its status. */
export interface HttpResponse {
  readonly status: number
  readonly headers: Headers
  /** The JSON body; null when there is none, as for a 204. */
  readonly body: unknown
}

interface HttpClientOptions {
  /** Sent with every request, below the request's own. */
  readonly headers?: Readonly<Record<string, string>>
  readonly fetch?: Fetch
}

const browserFetch: Fetch = (url, init) => fetch(url, init)

/**
 * Talks JSON over HTTP to one origin: the only place a transport failure
 * becomes a GatewayError. Nothing here logs a request, and an error never
 * carries one: its headers hold the credentials.
 */
export class HttpClient {
  readonly #base: URL
  readonly #headers: Readonly<Record<string, string>>
  readonly #fetch: Fetch

  constructor(baseUrl: string, options: HttpClientOptions = {}) {
    this.#base = new URL(baseUrl)
    this.#headers = options.headers ?? {}
    this.#fetch = options.fetch ?? browserFetch
  }

  /**
   * Sends `request` and reads its answer, of any status. Throws a
   * GatewayError when nothing answered (`unavailable`), when the body is
   * not JSON (`invalid-response`), or when the target is on another origin,
   * which would hand the credentials to it (`invalid-response`: only a
   * Link header GitHub sent can name one).
   */
  async send(request: HttpRequest): Promise<HttpResponse> {
    const url = this.#urlOf(request.target)
    const json = request.body !== undefined
    let response: Response
    try {
      response = await this.#fetch(url, {
        method: request.method,
        headers: {
          ...this.#headers,
          ...request.headers,
          ...(json ? { "Content-Type": "application/json" } : {}),
        },
        ...(json ? { body: JSON.stringify(request.body) } : {}),
      })
    } catch (cause: unknown) {
      throw new GatewayError("unavailable", { cause })
    }
    return {
      status: response.status,
      headers: response.headers,
      body: await bodyOf(response),
    }
  }

  #urlOf(target: string): string {
    let url: URL
    try {
      url = new URL(target, this.#base)
    } catch (cause: unknown) {
      throw new GatewayError("invalid-response", { cause })
    }
    if (url.origin !== this.#base.origin) {
      throw new GatewayError("invalid-response", {
        details: `refused to call ${url.origin}, outside ${this.#base.origin}`,
      })
    }
    return url.href
  }
}

async function bodyOf(response: Response): Promise<unknown> {
  let text: string
  try {
    text = await response.text()
  } catch (cause: unknown) {
    throw new GatewayError("unavailable", { cause })
  }
  if (text.trim() === "") {
    return null
  }
  try {
    return JSON.parse(text) as unknown
  } catch (cause: unknown) {
    throw new GatewayError("invalid-response", { cause })
  }
}

// RFC 9110: 2xx is success.
const SUCCESS_MIN = 200
const SUCCESS_MAX = 299

export function isSuccess(response: HttpResponse): boolean {
  return response.status >= SUCCESS_MIN && response.status <= SUCCESS_MAX
}

/** The body, parsed with `schema`; `invalid-response` when it does not fit. */
export function parseBody<Schema extends z.ZodType>(
  response: HttpResponse,
  schema: Schema
): z.output<Schema> {
  const parsed = schema.safeParse(response.body)
  if (!parsed.success) {
    throw new GatewayError("invalid-response", { cause: parsed.error })
  }
  return parsed.data
}

/** A successful answer's body, parsed; any other status is a GatewayError. */
export function successBody<Schema extends z.ZodType>(
  response: HttpResponse,
  schema: Schema
): z.output<Schema> {
  if (!isSuccess(response)) {
    throw gatewayErrorOfResponse(response)
  }
  return parseBody(response, schema)
}

// What JSON APIs (GitHub's among them) say on failure: `{ "message": … }`.
const failureBodySchema = z.object({ message: z.string() })

/** The other side's own words about a failure, when it gave some. */
export function failureMessageOf(response: HttpResponse): string | null {
  const parsed = failureBodySchema.safeParse(response.body)
  return parsed.success ? parsed.data.message : null
}

/** A failed answer, as the GatewayError the UI maps to a message. */
export function gatewayErrorOfResponse(response: HttpResponse): GatewayError {
  return new GatewayError(gatewayKindOfResponse(response), {
    details: failureMessageOf(response),
  })
}

const UNAUTHORIZED = 401
const FORBIDDEN = 403
const NOT_FOUND = 404
const CONFLICT = 409
const TOO_MANY_REQUESTS = 429
const SERVER_ERROR_MIN = 500

/**
 * A 403 is a rate limit when the quota is spent (GitHub's primary limit)
 * or a wait is asked (its secondary limit); otherwise the token may not.
 */
function isRateLimited({ status, headers }: HttpResponse): boolean {
  return (
    status === TOO_MANY_REQUESTS ||
    (status === FORBIDDEN &&
      (headers.get("x-ratelimit-remaining") === "0" ||
        headers.has("retry-after")))
  )
}

function gatewayKindOfResponse(response: HttpResponse): GatewayErrorKind {
  if (isRateLimited(response)) {
    return "rate-limited"
  }
  const { status } = response
  if (status === UNAUTHORIZED || status === FORBIDDEN) {
    return "unauthorized"
  }
  if (status === NOT_FOUND) {
    return "not-found"
  }
  if (status === CONFLICT) {
    return "conflict"
  }
  if (status >= SERVER_ERROR_MIN) {
    return "unavailable"
  }
  // 405, 422 and the other refusals of a request as sent.
  return "rejected"
}

import type { z } from "zod"

import { GatewayError } from "@/shared/application"
import {
  HttpClient,
  successBody,
  type Fetch,
  type HttpMethod,
  type HttpResponse,
} from "@/shared/infrastructure/http-client"

import type { GitHubTokenSource } from "../../application/ports/github-token-source"
import type { GitHubToken } from "../../domain/credentials"
import {
  fullNameOf,
  type GitHubRepository,
} from "../../domain/github-repository"
import type { PullRequestNumber } from "../../domain/pull-request"
import { MalformedAnswer, nextPageOf } from "./mapper"

const GITHUB_API = "https://api.github.com"
// The REST API version the schemas in dto.ts were written against.
const API_VERSION = "2022-11-28"
// The most items GitHub gives in one page.
const PAGE_SIZE = 100
// GitHub lists at most 3000 files of a pull request, 30 pages of 100; no
// list read here is longer.
const MAX_PAGES = 30

/**
 * Maps an answer to the domain; one the mapper refuses is the GatewayError
 * `invalid-response`, as one that does not parse.
 */
export function toDomain<Dto, Value>(
  dto: Dto,
  map: (dto: Dto) => Value
): Value {
  try {
    return map(dto)
  } catch (cause: unknown) {
    if (cause instanceof MalformedAnswer) {
      throw new GatewayError("invalid-response", { cause })
    }
    throw cause
  }
}

/** `/repos/owner/name`: both parts were checked safe for a path. */
export function repositoryPath(repository: GitHubRepository): string {
  return `/repos/${fullNameOf(repository)}`
}

export function pullRequestPath(
  repository: GitHubRepository,
  number: PullRequestNumber
): string {
  return `${repositoryPath(repository)}/pulls/${number}`
}

/** A path with its segments escaped, as a branch name in a URL. */
export function escapedPath(path: string): string {
  return path.split("/").map(encodeURIComponent).join("/")
}

function withPageSize(target: string): string {
  return `${target}${target.includes("?") ? "&" : "?"}per_page=${PAGE_SIZE}`
}

/** The GitHub REST API, called with the token of the moment. */
export class GitHubApi {
  readonly #tokens: GitHubTokenSource
  readonly #client: HttpClient

  constructor(tokens: GitHubTokenSource, fetch?: Fetch) {
    this.#tokens = tokens
    this.#client = new HttpClient(GITHUB_API, {
      headers: {
        Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": API_VERSION,
      },
      ...(fetch === undefined ? {} : { fetch }),
    })
  }

  /**
   * The calls of one operation, with the token read once for them all.
   * Throws `unauthorized` when there is no token.
   */
  async session(): Promise<GitHubSession> {
    const token = await this.#tokens.token()
    if (token === null) {
      throw new GatewayError("unauthorized", {
        details: "no GitHub token: gh is not logged in and none was pasted",
      })
    }
    return new GitHubSession(this.#client, token)
  }
}

/** Calls made with one token, in its header and never in a URL. */
export class GitHubSession {
  readonly #client: HttpClient
  readonly #token: GitHubToken

  constructor(client: HttpClient, token: GitHubToken) {
    this.#client = client
    this.#token = token
  }

  /** The answer, whatever its status. */
  send(
    method: HttpMethod,
    target: string,
    body?: unknown
  ): Promise<HttpResponse> {
    return this.#client.send({
      method,
      target,
      headers: { Authorization: `Bearer ${this.#token}` },
      ...(body === undefined ? {} : { body }),
    })
  }

  /** A resource; a failed answer is a GatewayError. */
  async read<Schema extends z.ZodType>(
    target: string,
    schema: Schema
  ): Promise<z.output<Schema>> {
    return successBody(await this.send("GET", target), schema)
  }

  /**
   * Every page of a list, following the Link header's `next`, each parsed
   * with `schema`.
   */
  async readPages<Schema extends z.ZodType>(
    target: string,
    schema: Schema
  ): Promise<readonly z.output<Schema>[]> {
    const pages: z.output<Schema>[] = []
    let next: string | null = withPageSize(target)
    while (next !== null && pages.length < MAX_PAGES) {
      const response = await this.send("GET", next)
      pages.push(successBody(response, schema))
      next = nextPageOf(response.headers.get("link"))
    }
    return pages
  }
}

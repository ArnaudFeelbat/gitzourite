import type { Brand } from "@/shared/domain"

/**
 * A repository on github.com, `owner/name`. Built only by a parser that
 * checks both parts against GitHub's own rules, so they are safe to place
 * in an API path as they are.
 */
export type GitHubRepository = Brand<
  { readonly owner: string; readonly name: string },
  "GitHubRepository"
>

// An account or organization: letters, digits and hyphens, never a leading
// hyphen, at most 39 characters. Underscores are allowed too: Enterprise
// Managed Users on github.com are `login_shortcode`.
const OWNER = /^[A-Za-z0-9_][A-Za-z0-9_-]{0,38}$/
// A repository: letters, digits, `.`, `-` and `_`, at most 100 characters;
// GitHub refuses `.` and `..`, which would also walk the API path.
const NAME = /^[A-Za-z0-9._-]{1,100}$/
const DOT_NAMES: readonly string[] = [".", ".."]

export function parseGitHubRepository(
  owner: string,
  name: string
): GitHubRepository | null {
  if (!OWNER.test(owner) || !NAME.test(name) || DOT_NAMES.includes(name)) {
    return null
  }
  // The brand is what this parser exists to give.
  return { owner, name } as GitHubRepository
}

/** `owner/name`, as GitHub writes a repository's full name. */
export function fullNameOf(repository: GitHubRepository): string {
  return `${repository.owner}/${repository.name}`
}

/** Which host a local repository's `origin` names. */
export type RemoteOrigin =
  | { readonly kind: "github"; readonly repository: GitHubRepository }
  /** The repository has no remote called `origin`. */
  | { readonly kind: "no-origin" }
  /** `origin` is not a github.com repository: GitLab, a server, a folder. */
  | { readonly kind: "other-host" }

// github.com answers on its own name, and on `ssh.github.com` port 443 for
// SSH through firewalls that only let HTTPS out.
const GITHUB_HOSTS: readonly string[] = [
  "github.com",
  "www.github.com",
  "ssh.github.com",
]

// `scheme://[user@]host[:port]/path`.
const URL_FORM =
  /^(?:https?|ssh|git|git\+ssh):\/\/(?:[^@/]+@)?([^/:@]+)(?::\d+)?\/(.*)$/i
// scp-like: `[user@]host:path`, with no scheme and no slash before the colon.
const SCP_FORM = /^(?:[^@/:]+@)?([^/:@]+):(?!\/\/)(.*)$/

const GIT_SUFFIX = ".git"

/** The host and the path of a remote URL, or null for a local path. */
function hostAndPath(
  url: string
): { readonly host: string; readonly path: string } | null {
  const match = URL_FORM.exec(url) ?? SCP_FORM.exec(url)
  const host = match?.[1]
  const path = match?.[2]
  return host === undefined || path === undefined ? null : { host, path }
}

/** `owner/name` from a URL path: trailing slashes and `.git` left out. */
function repositoryOfPath(path: string): GitHubRepository | null {
  const trimmed = path.replace(/^\/+/, "").replace(/\/+$/, "")
  const withoutSuffix = trimmed.endsWith(GIT_SUFFIX)
    ? trimmed.slice(0, -GIT_SUFFIX.length)
    : trimmed
  const segments = withoutSuffix.split("/")
  const [owner, name] = segments
  if (segments.length !== 2 || owner === undefined || name === undefined) {
    return null
  }
  return parseGitHubRepository(owner, name)
}

/**
 * Which host `origin`'s URL (null: no `origin`) names. Every form git
 * accepts for github.com counts, its host compared case-insensitively;
 * anything else, a GitHub URL that names no repository included, is
 * another host.
 */
export function remoteOriginOf(url: string | null): RemoteOrigin {
  if (url === null) {
    return { kind: "no-origin" }
  }
  const parts = hostAndPath(url.trim())
  if (parts === null || !GITHUB_HOSTS.includes(parts.host.toLowerCase())) {
    return { kind: "other-host" }
  }
  const repository = repositoryOfPath(parts.path)
  return repository === null
    ? { kind: "other-host" }
    : { kind: "github", repository }
}

import { assertNever } from "@/shared/domain"

import {
  parseCommitSha,
  type CommitSha,
  type CommitSummary,
  type Signature,
} from "../../domain/commit"
import type { ChangedFile, FileStatus } from "../../domain/commit-detail"
import type { DiffHunk, DiffLine, FileDiff } from "../../domain/file-diff"
import type { GitRef, HistoryHead, RepositoryRefs } from "../../domain/refs"
import { seededRandom, seedOf, type Random } from "./mock-random"

/** A file a mock commit changed, with the diff it shows. */
export interface MockFile extends ChangedFile {
  readonly diff: FileDiff
}

export interface MockCommit extends CommitSummary {
  /** The message after the summary; empty for a one-line message. */
  readonly body: string
  readonly files: readonly MockFile[]
}

/** A fictional repository: its commits newest first, and its refs. */
export interface MockRepository {
  readonly commits: readonly MockCommit[]
  readonly refs: RepositoryRefs
}

/** A diff of lines, as every non-binary mock change has. */
type TextDiff = Extract<FileDiff, { readonly kind: "text" }>

/** The diff a real side would cut short (src-tauri/src/git/diff.rs). */
export const MOCK_MAX_DIFF_LINES = 5000

/** A path whose diff fails to read, so the diff's error state can be seen. */
export const MOCK_UNREADABLE_FILE = "docs/corrompu.md"

const EPOCH_SECONDS = Date.UTC(2025, 0, 6, 9) / 1000
const MINUTE = 60
const HOUR = 60 * MINUTE

const AUTHORS: readonly Omit<Signature, "date">[] = [
  { name: "Camille Martin", email: "camille.martin@example.com" },
  { name: "Hugo Bernard", email: "hugo@example.com" },
  { name: "Léa Dubois", email: "lea.dubois@example.com" },
  { name: "Noah Petit", email: "noah.petit@example.com" },
  { name: "Inès Moreau", email: "ines@example.com" },
]
/** Who commits a release merged on the hosting side. */
const HOSTING_COMMITTER: Omit<Signature, "date"> = {
  name: "GitHub",
  email: "noreply@github.com",
}

const VERBS = [
  "Add",
  "Fix",
  "Refine",
  "Extract",
  "Test",
  "Document",
  "Speed up",
  "Simplify",
  "Rework",
  "Polish",
] as const
const TOPICS = [
  "the branch list",
  "date formatting",
  "the diff viewer",
  "keyboard navigation",
  "the toolbar",
  "error messages",
  "the settings dialog",
  "the commit graph",
  "the clone dialog",
  "remote tracking",
  "the command palette",
  "tab restoration",
  "the empty states",
  "dark theme contrast",
  "the file watcher",
] as const
const FEATURE_WORDS = [
  "onglets",
  "recherche",
  "palette",
  "graphe",
  "themes",
  "clavier",
  "diff",
  "tags",
  "remotes",
  "fusion",
  "conflits",
  "statut",
  "favoris",
  "export",
  "notifications",
  "raccourcis",
  "historique",
  "filtres",
  "avatars",
  "sidebar",
  "toolbar",
  "dialogues",
  "i18n",
  "watcher",
  "cherry-pick",
] as const
const BODIES = [
  "The previous version read the whole list on every render.\nIt now keeps what it already read.",
  "Reported on a repository with thousands of branches.",
  "Keeps the behaviour, only the names change.",
  "The keyboard reaches every control again, in reading order.",
  "Covers the case where the folder is gone since the last launch.",
] as const
const PATHS = [
  "src/app/app-layout.tsx",
  "src/app/app-toolbar.tsx",
  "src/modules/branches/ui/branch-list.tsx",
  "src/modules/history/domain/lane-layout.ts",
  "src/modules/history/ui/graph-row.tsx",
  "src/shared/ui/components/ui/button.tsx",
  "src/shared/ui/i18n/locales/fr.json",
  "src/shared/ui/i18n/locales/en.json",
  "src-tauri/src/git/runner.rs",
  "src-tauri/src/commands.rs",
  "src/components/Mon composant été.tsx",
  "docs/guide d’installation.md",
  "package.json",
  "README.md",
] as const
const CODE = [
  "export function readBranches(repository: Repository) {",
  "  const branches = await history.refs(repository.path)",
  '  return branches.filter((branch) => branch.kind === "local")',
  "}",
  "",
  'import { useTranslation } from "react-i18next"',
  "  if (selection === null) {",
  "    return",
  "  }",
  "const PAGE_SIZE = 200",
  '  <Button variant="ghost" onClick={onRefresh}>',
  '    {t("toolbar.refresh")}',
  "  </Button>",
  "fn parse_line(line: &str) -> Option<Line> {",
  "    let (marker, content) = line.split_at(1);",
  "  // Columns never move, so a lane is a straight line.",
  '  "title": "Historique",',
] as const

type Special = (random: Random) => readonly MockFile[]

/** Commits that show each kind of change at least once, in turn. */
const SPECIAL_CHANGES: readonly {
  readonly subject: string
  readonly files: Special
}[] = [
  {
    subject: "Rename the date helpers",
    files: (random) => [
      changed(random, "renamed", "src/shared/format-date.ts", {
        oldPath: "src/lib/date.ts",
        lines: 0,
      }),
      changed(random, "renamed", "src/shared/format-number.ts", {
        oldPath: "src/lib/number.ts",
      }),
    ],
  },
  {
    subject: "Add the application logo",
    files: (random) => [
      binary("added", "public/logo.png"),
      changed(random, "modified", "index.html"),
    ],
  },
  {
    subject: "Vendor the generated GitHub schema",
    files: () => [huge("src/generated/github-schema.ts", 24_000)],
  },
  {
    subject: "Remove the legacy theme",
    files: (random) => [
      changed(random, "deleted", "src/styles/legacy-theme.css"),
      binary("deleted", "public/legacy-background.jpg"),
      changed(random, "modified", "src/index.css"),
    ],
  },
  {
    subject: "Document the unreadable case",
    files: (random) => [
      changed(random, "added", MOCK_UNREADABLE_FILE),
      changed(random, "type-changed", "scripts/release"),
      changed(random, "copied", "docs/guide-en.md", {
        oldPath: "docs/guide d’installation.md",
      }),
    ],
  },
]

/** The repository name of a path: its last segment. */
export function repositoryNameOf(path: string): string {
  return path.slice(path.lastIndexOf("/") + 1)
}

// Built once per name, on first use: a few hundred commits with diffs.
const built = new Map<string, MockRepository>()

/**
 * The fictional repository at `path`, chosen by its folder name as the
 * repositories mock chooses outcomes: `brouillon` has no commit yet,
 * `lanterne` has a detached HEAD, any other name a history of its own,
 * seeded by the name.
 */
export function mockRepositoryAt(path: string): MockRepository {
  const name = repositoryNameOf(path)
  const existing = built.get(name)
  if (existing !== undefined) {
    return existing
  }
  const repository =
    name === "brouillon"
      ? EMPTY_REPOSITORY
      : simulateHistory(seedOf(name), name === "lanterne")
  built.set(name, repository)
  return repository
}

const EMPTY_REPOSITORY: MockRepository = {
  commits: [],
  refs: { head: { kind: "unborn", branch: "main" }, refs: [] },
}

interface Branch {
  readonly name: string
  tip: CommitSha
  remaining: number
}

/**
 * A team's months of work: features branch off `develop`, interleave and
 * merge back; every few merges `develop` is released into `main` and
 * tagged; one octopus merge lands three documentation branches at once.
 * Some branches stay open, ahead of or behind their remote; one exists only
 * on the remote.
 */
function simulateHistory(seed: number, detached: boolean): MockRepository {
  const random = seededRandom(seed)
  const created: MockCommit[] = []
  const tags: GitRef[] = []
  let time = EPOCH_SECONDS
  let featureCommits = 0
  let specialsUsed = 0

  const commit = (
    subject: string,
    parents: readonly CommitSha[],
    options: {
      readonly files?: readonly MockFile[]
      readonly committer?: Omit<Signature, "date">
    } = {}
  ): CommitSha => {
    time += random.between(20 * MINUTE, 5 * HOUR)
    const date = new Date(time * 1000)
    const author = random.pick(AUTHORS)
    const sha = shaOf(seed, created.length)
    created.push({
      sha,
      parents,
      author: { ...author, date },
      committer: { ...(options.committer ?? author), date },
      subject,
      body: random.next() < 0.3 ? random.pick(BODIES) : "",
      files: options.files ?? ordinaryChanges(random),
    })
    return sha
  }
  const featureCommit = (branch: Branch): CommitSha => {
    featureCommits += 1
    const special =
      featureCommits % 9 === 4 ? SPECIAL_CHANGES[specialsUsed] : undefined
    if (special !== undefined) {
      specialsUsed += 1
      return commit(special.subject, [branch.tip], {
        files: special.files(random),
      })
    }
    return commit(`${random.pick(VERBS)} ${random.pick(TOPICS)}`, [branch.tip])
  }

  let main = commit("Initial commit", [], {
    files: [
      changed(random, "added", "README.md"),
      changed(random, "added", "package.json"),
      changed(random, "added", "src/main.tsx"),
    ],
  })
  for (let step = 0; step < 3; step += 1) {
    main = commit(`${random.pick(VERBS)} ${random.pick(TOPICS)}`, [main])
  }
  tags.push({ kind: "tag", name: "v0.1.0", target: main })
  let develop = main
  let merged = 0
  const open: Branch[] = []

  const finish = (branch: Branch) => {
    develop = commit(`Merge branch '${branch.name}' into develop`, [
      develop,
      branch.tip,
    ])
    open.splice(open.indexOf(branch), 1)
    merged += 1
    if (merged % 6 === 0) {
      main = commit("Merge branch 'develop'", [main, develop], {
        committer: HOSTING_COMMITTER,
        files: [changed(random, "modified", "package.json")],
      })
      tags.push({
        kind: "tag",
        name: `v0.${merged / 6 + 1}.0`,
        target: main,
      })
    }
  }
  const step = () => {
    if (random.next() < 0.12) {
      develop = commit(`${random.pick(VERBS)} ${random.pick(TOPICS)}`, [
        develop,
      ])
      return
    }
    const branch = random.pick(open)
    branch.tip = featureCommit(branch)
    branch.remaining -= 1
    if (branch.remaining === 0) {
      finish(branch)
    }
  }

  FEATURE_WORDS.forEach((word, index) => {
    for (const prefix of index === 12 ? [] : ["feat", "fix"]) {
      if (prefix === "fix" && index % 3 !== 0) {
        continue
      }
      open.push({
        name: `${prefix}/${word}`,
        tip: develop,
        remaining: random.between(3, 9),
      })
      while (open.length >= 3) {
        step()
      }
    }
    if (index === 12) {
      const documentation = ["docs/api", "docs/guide", "docs/faq"].map((name) =>
        commit(`Write ${name.slice("docs/".length)} pages`, [develop], {
          files: [changed(random, "added", `${name}.md`)],
        })
      )
      develop = commit(
        "Merge branches 'docs/api', 'docs/guide' and 'docs/faq' into develop",
        [develop, ...documentation]
      )
    }
  })

  // What stays open: the first branch is behind its remote by two commits,
  // the second one ahead of it by one, and one branch is only on the remote.
  const [behind, ahead] = open
  const remotes: GitRef[] = [
    { kind: "remote-branch", name: "origin/main", target: main },
  ]
  const locals: GitRef[] = [
    { kind: "local-branch", name: "main", target: main },
  ]
  if (behind !== undefined) {
    locals.push({ kind: "local-branch", name: behind.name, target: behind.tip })
    let remoteTip = behind.tip
    for (let extra = 0; extra < 2; extra += 1) {
      remoteTip = featureCommit({ ...behind, tip: remoteTip })
    }
    remotes.push({
      kind: "remote-branch",
      name: `origin/${behind.name}`,
      target: remoteTip,
    })
  }
  if (ahead !== undefined) {
    remotes.push({
      kind: "remote-branch",
      name: `origin/${ahead.name}`,
      target: ahead.tip,
    })
    ahead.tip = featureCommit(ahead)
    locals.push({ kind: "local-branch", name: ahead.name, target: ahead.tip })
  }
  let exported = develop
  for (let extra = 0; extra < 2; extra += 1) {
    exported = commit(`${random.pick(VERBS)} the export`, [exported])
  }
  remotes.push({
    kind: "remote-branch",
    name: "origin/feat/export-pdf",
    target: exported,
  })
  remotes.push({
    kind: "remote-branch",
    name: "origin/develop",
    target: develop,
  })
  // Local develop is ahead of origin/develop.
  for (let extra = 0; extra < 2; extra += 1) {
    develop = commit(`${random.pick(VERBS)} ${random.pick(TOPICS)}`, [develop])
  }
  locals.push({ kind: "local-branch", name: "develop", target: develop })

  const commits = [...created].reverse()
  const head: HistoryHead =
    detached && commits[40] !== undefined
      ? { kind: "detached", sha: commits[40].sha }
      : { kind: "branch", name: "develop", sha: develop }
  return {
    commits,
    refs: {
      head,
      // Refname order, as `git for-each-ref` gives them.
      refs: [
        ...sortByName(locals),
        ...sortByName(remotes),
        ...sortByName(tags),
      ],
    },
  }
}

function sortByName(refs: readonly GitRef[]): readonly GitRef[] {
  return [...refs].sort((left, right) => (left.name < right.name ? -1 : 1))
}

/** A stable, well-formed id for the `index`th commit of a repository. */
function shaOf(seed: number, index: number): CommitSha {
  const random = seededRandom(seed ^ Math.imul(index + 1, 2654435761))
  const hex = Array.from({ length: 5 }, () =>
    Math.floor(random.next() * 2 ** 32)
      .toString(16)
      .padStart(8, "0")
  ).join("")
  const sha = parseCommitSha(hex)
  if (sha === null) {
    throw new Error(`The mock made a malformed sha: ${hex}`)
  }
  return sha
}

/** One to four files of the code base, mostly modified. */
function ordinaryChanges(random: Random): readonly MockFile[] {
  const count = random.between(1, 4)
  const paths = new Set<string>()
  while (paths.size < count) {
    paths.add(random.pick(PATHS))
  }
  return [...paths].map((path) => {
    const roll = random.next()
    if (roll < 0.1) {
      return changed(random, "added", path.replace(/(\.\w+)$/, "-2$1"))
    }
    return changed(random, "modified", path)
  })
}

function changed(
  random: Random,
  status: FileStatus,
  path: string,
  options: { readonly oldPath?: string; readonly lines?: number } = {}
): MockFile {
  const diff = textDiff(random, status, options.lines)
  const lines = diff.hunks.flatMap((hunk) => hunk.lines)
  return {
    status,
    path,
    oldPath: options.oldPath ?? null,
    additions: lines.filter((line) => line.kind === "addition").length,
    deletions: lines.filter((line) => line.kind === "deletion").length,
    diff,
  }
}

function binary(status: FileStatus, path: string): MockFile {
  return {
    status,
    path,
    oldPath: null,
    additions: null,
    deletions: null,
    diff: { kind: "binary" },
  }
}

/** A generated file far beyond the cap: its diff is cut short. */
function huge(path: string, lineCount: number): MockFile {
  const lines = Array.from(
    { length: MOCK_MAX_DIFF_LINES },
    (_, index): DiffLine => ({
      kind: "addition",
      content: `  field${index}: Scalars["String"]`,
      oldNumber: null,
      newNumber: index + 1,
      noNewline: false,
    })
  )
  return {
    status: "added",
    path,
    oldPath: null,
    additions: lineCount,
    deletions: 0,
    diff: {
      kind: "text",
      hunks: [{ header: `@@ -0,0 +1,${lineCount} @@`, lines }],
      truncated: true,
    },
  }
}

function codeLines(random: Random, count: number): string[] {
  return Array.from({ length: count }, () => random.pick(CODE))
}

/** A plausible diff for a change of `status`. */
function textDiff(
  random: Random,
  status: FileStatus,
  lineCount = random.between(4, 40)
): TextDiff {
  if (lineCount === 0) {
    return { kind: "text", hunks: [], truncated: false }
  }
  switch (status) {
    case "added":
    case "copied": {
      const lines = codeLines(random, lineCount).map(
        (content, index): DiffLine => ({
          kind: "addition",
          content,
          oldNumber: null,
          newNumber: index + 1,
          // Now and then a file ends without a newline.
          noNewline: index === lineCount - 1 && lineCount % 5 === 0,
        })
      )
      return {
        kind: "text",
        hunks: [{ header: `@@ -0,0 +1,${lineCount} @@`, lines }],
        truncated: false,
      }
    }
    case "deleted": {
      const lines = codeLines(random, lineCount).map(
        (content, index): DiffLine => ({
          kind: "deletion",
          content,
          oldNumber: index + 1,
          newNumber: null,
          noNewline: false,
        })
      )
      return {
        kind: "text",
        hunks: [{ header: `@@ -1,${lineCount} +0,0 @@`, lines }],
        truncated: false,
      }
    }
    case "modified":
    case "renamed":
    case "type-changed":
      return {
        kind: "text",
        hunks: modifiedHunks(random, random.between(1, 3)),
        truncated: false,
      }
    default:
      return assertNever(status)
  }
}

const CONTEXT_LINES = 3

/** Hunks of context, deletions and additions, numbered on both sides. */
function modifiedHunks(random: Random, count: number): DiffHunk[] {
  let oldLine = random.between(1, 20)
  let newLine = oldLine
  return Array.from({ length: count }, () => {
    const deleted = random.between(0, 4)
    const added = random.between(deleted === 0 ? 1 : 0, 6)
    const lines: DiffLine[] = []
    const context = () => {
      lines.push({
        kind: "context",
        content: random.pick(CODE),
        oldNumber: oldLine,
        newNumber: newLine,
        noNewline: false,
      })
      oldLine += 1
      newLine += 1
    }
    const oldStart = oldLine
    const newStart = newLine
    for (let index = 0; index < CONTEXT_LINES; index += 1) context()
    for (let index = 0; index < deleted; index += 1) {
      lines.push({
        kind: "deletion",
        content: random.pick(CODE),
        oldNumber: oldLine,
        newNumber: null,
        noNewline: false,
      })
      oldLine += 1
    }
    for (let index = 0; index < added; index += 1) {
      lines.push({
        kind: "addition",
        content: random.pick(CODE),
        oldNumber: null,
        newNumber: newLine,
        noNewline: false,
      })
      newLine += 1
    }
    for (let index = 0; index < CONTEXT_LINES; index += 1) context()
    const oldCount = CONTEXT_LINES * 2 + deleted
    const newCount = CONTEXT_LINES * 2 + added
    const gap = random.between(10, 60)
    oldLine += gap
    newLine += gap
    return {
      header: `@@ -${oldStart},${oldCount} +${newStart},${newCount} @@ ${random.pick(TOPICS)}`,
      lines,
    }
  })
}

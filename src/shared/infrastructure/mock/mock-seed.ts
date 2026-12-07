import { assertNever } from "@/shared/domain"

import type {
  MockChange,
  MockChangeStatus,
  MockCommit,
  MockDiffHunk,
  MockDiffLine,
  MockFile,
  MockFileDiff,
  MockFileStatus,
  MockHead,
  MockLocalBranch,
  MockOperation,
  MockRemoteBranch,
  MockRemoteTag,
  MockSignature,
  MockStash,
  MockTag,
  MockWorkingCopySeed,
} from "./mock-git-types"
import { freshSha } from "./mock-commits"
import { seededRandom, seedOf, type Random } from "./mock-random"

/**
 * A fictional repository as it starts: every commit newest first (a remote's
 * commits no fetch brought yet included), HEAD, the branches, the tags, and
 * what each remote holds. Immutable: a world copies it before changing it.
 */
export interface MockRepositorySeed {
  readonly commits: readonly MockCommit[]
  readonly head: MockHead
  readonly localBranches: readonly MockLocalBranch[]
  /** The remote-tracking branches: what the last fetch saw. */
  readonly remoteBranches: readonly MockRemoteBranch[]
  readonly tags: readonly MockTag[]
  /** The remotes' own branches: what a fetch would see. */
  readonly remotes: readonly MockRemoteBranch[]
  /** The remotes' own tags. */
  readonly remoteTags: readonly MockRemoteTag[]
  /** The remotes' names. */
  readonly remoteNames: readonly string[]
  /** What is staged, changed and unmerged, as it starts. */
  readonly workingCopy: MockWorkingCopySeed
  /** The operation stopped in progress on those unmerged files, if any. */
  readonly operation: MockOperation | null
  /** The stashes, newest first. */
  readonly stashes: readonly MockStash[]
}

/** A diff of lines, as every non-binary mock change has. */
type TextDiff = Extract<MockFileDiff, { readonly kind: "text" }>

/** The diff a real side would cut short (src-tauri/src/git/diff.rs). */
export const MOCK_MAX_DIFF_LINES = 5000

/** A path whose diff fails to read, so the diff's error state can be seen. */
export const MOCK_UNREADABLE_FILE = "docs/corrompu.md"

/** A tag of every seeded history that was never pushed to `origin`. */
export const MOCK_LOCAL_ONLY_TAG = "essai-local"

/** The remote every seeded repository was cloned from. */
const ORIGIN = "origin"

const EPOCH_SECONDS = Date.UTC(2025, 0, 6, 9) / 1000
const MINUTE = 60
const HOUR = 60 * MINUTE

const AUTHORS: readonly Omit<MockSignature, "date">[] = [
  { name: "Camille Martin", email: "camille.martin@example.com" },
  { name: "Hugo Bernard", email: "hugo@example.com" },
  { name: "Léa Dubois", email: "lea.dubois@example.com" },
  { name: "Noah Petit", email: "noah.petit@example.com" },
  { name: "Inès Moreau", email: "ines@example.com" },
]
/** Who commits a release merged on the hosting side. */
const HOSTING_COMMITTER: Omit<MockSignature, "date"> = {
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

// Built once per name, on first use: a few hundred commits with diffs. Seeds
// are immutable, so every world may start from the same one.
const seeds = new Map<string, MockRepositorySeed>()

/**
 * How the fictional repository named `name` starts, chosen by name as the
 * repositories mock chooses outcomes: `brouillon` has no commit yet,
 * `lanterne` has a detached HEAD, `canopee` has a merged feature branch
 * checked out, `atelier` has no remote, any other name a history of its
 * own, seeded by the name, with `develop` checked out. `canopee` has work
 * in progress of every kind, `lanterne` a cherry-pick stopped on
 * conflicts; the others are clean.
 *
 * What the mocks then answer, so every outcome can be tried in `pnpm dev`:
 * - switching to a branch whose name holds "conflit" would overwrite local
 *   changes;
 * - every fetch, push and pull of `lanterne` finds no network, nor does
 *   deleting a tag on its `origin`;
 * - every release tag (`v0.1.0`, …) is on `origin` too, `essai-local` only
 *   here: deleting it on `origin` finds it absent there;
 * - a commit, a squash merge or a continue whose message says "WIP" is
 *   refused by the commit-msg hook;
 * - merging a branch whose name holds "conflit" stops on conflicts in
 *   `src/app/app-layout.tsx` and `package.json`, as a merge (a squash
 *   merge in squash mode);
 * - cherry-picking a commit that changes `package.json`, or one of
 *   `origin/feat/export-pdf` (subjects ending in "the export"), stops on a
 *   conflict in `package.json`, as a cherry-pick, the commits after it
 *   pending;
 * - reverting a commit HEAD holds that changes `package.json` stops on a
 *   conflict there, as a revert; one HEAD does not hold has nothing to
 *   undo;
 * - dropping a commit stops, as a rebase, on a later commit changing
 *   `package.json` when the dropped one changes it too; moving a commit
 *   below its parent stops when both change it;
 * - a merge, a pull, a cherry-pick or a revert while tracked files have changes
 *   (staged or not; untracked files do not count) is refused as
 *   would-overwrite, git listing them, and a drop or a move as
 *   dirty-working-tree: `canopee`;
 * - an operation in progress refuses merges, pulls, cherry-picks, reverts,
 *   resets, rewords, drops, moves and checkouts:
 *   `lanterne`, whose cherry-pick continues into one commit on its
 *   detached HEAD, or aborts leaving HEAD where it is;
 * - the first branch left open is behind its remote: merging or pulling
 *   its `origin/` branch fast-forwards it, checked out or not; the second
 *   is ahead of its remote, which has a commit pushed by others since, so
 *   pulling it needs a merge or a rebase, never a fast-forward;
 *   `origin/develop` and the merged branches are up to date;
 * - every repository with a history has two stashes, older than HEAD's
 *   tip: one on the first feature branch left open (a change to
 *   `src/app/app-layout.tsx` and an untracked note), one on `main` (a
 *   change to `package.json` among others);
 * - applying or popping a stash that changes `package.json` stops on a
 *   conflict there, with no operation in progress, the stash kept;
 * - applying or popping a stash over tracked changes to a file it changes,
 *   or an untracked file where it has one, is refused as would-overwrite,
 *   git listing them: `canopee`'s stash on its feature branch;
 * - stashing with nothing to stash says so, as git does; with unmerged
 *   files, or an operation in progress, it is refused: `lanterne`.
 */
export function mockSeedNamed(name: string): MockRepositorySeed {
  const existing = seeds.get(name)
  if (existing !== undefined) {
    return existing
  }
  const simulated =
    name === "brouillon"
      ? EMPTY_SEED
      : simulateHistory(seedOf(name), HEADS_BY_NAME.get(name) ?? DEVELOP)
  const local = LOCAL_ONLY.has(name) ? withoutRemotes(simulated) : simulated
  const seed = {
    ...local,
    workingCopy: workingCopyOf(name),
    operation: STOPPED_OPERATIONS.has(name) ? stoppedCherryPick(local) : null,
    stashes: seededStashes(name, local),
  }
  seeds.set(name, seed)
  return seed
}

/** A stash's file that the history changed since: popping it conflicts there. */
export const MOCK_STASH_CONFLICT_FILE = "package.json"

/** How long after its base each seeded stash was made. */
const STASH_DELAYS = { feature: 25 * MINUTE, main: 10 * MINUTE } as const

/**
 * The stashes a history starts with, newest first: work put aside on the
 * tip of the first feature branch left open, and an idea tried on
 * `main`'s, as GitKraken's own screenshots show them. Both are older than
 * HEAD's tip. None without a history.
 */
function seededStashes(
  name: string,
  {
    commits,
    localBranches,
  }: Omit<MockRepositorySeed, "workingCopy" | "operation" | "stashes">
): readonly MockStash[] {
  const random = seededRandom(seedOf(`${name}:stashes`))
  const commitOf = (tip: string | undefined) =>
    commits.find(({ sha }) => sha === tip)
  const feature = localBranches.find(
    ({ name: branch }) => branch !== "main" && branch !== "develop"
  )
  const featureTip = commitOf(feature?.tip)
  const main = commitOf(localBranches.find((each) => each.name === "main")?.tip)
  if (feature === undefined || featureTip === undefined || main === undefined) {
    return []
  }
  const after = (date: Date, seconds: number) =>
    new Date(date.getTime() + seconds * 1000)
  const onFeature = `WIP on ${feature.name}: ${featureTip.sha.slice(0, 7)} ${featureTip.subject}`
  const onMain = "On main: essai d’un thème sombre"
  const stashes: readonly MockStash[] = [
    {
      sha: freshSha(commits.length, [featureTip.sha], onFeature),
      base: featureTip.sha,
      message: onFeature,
      date: after(featureTip.committer.date, STASH_DELAYS.feature),
      changes: [
        pending(random, "modified", "src/app/app-layout.tsx"),
        pending(random, "untracked", "notes/à reprendre.md"),
      ],
    },
    {
      sha: freshSha(commits.length, [main.sha], onMain),
      base: main.sha,
      message: onMain,
      date: after(main.committer.date, STASH_DELAYS.main),
      changes: [
        pending(random, "modified", "src/index.css"),
        pending(random, "modified", MOCK_STASH_CONFLICT_FILE),
        pending(random, "added", "src/styles/theme-sombre.css"),
      ],
    },
  ]
  return stashes.toSorted(
    (one, other) => other.date.getTime() - one.date.getTime()
  )
}

/** Repositories that start with a cherry-pick stopped on their conflicts. */
const STOPPED_OPERATIONS: ReadonlySet<string> = new Set(["lanterne"])

/**
 * A cherry-pick stopped on the newest commit HEAD lacks that a branch shows
 * and is no merge, one changing `package.json` when there is one, as its
 * conflicts say.
 */
function stoppedCherryPick({
  commits,
  head,
  localBranches,
  remoteBranches,
}: Omit<
  MockRepositorySeed,
  "workingCopy" | "operation" | "stashes"
>): MockOperation {
  const headSha =
    head.kind === "detached"
      ? head.sha
      : head.kind === "branch"
        ? localBranches.find(({ name }) => name === head.name)?.tip
        : undefined
  if (headSha === undefined) {
    throw new Error("The mock stops a cherry-pick only on a commit")
  }
  const parentsOf = new Map(commits.map(({ sha, parents }) => [sha, parents]))
  const reachableFrom = (tips: readonly string[]): ReadonlySet<string> => {
    const reachable = new Set<string>()
    const pending = [...tips]
    for (let sha = pending.pop(); sha !== undefined; sha = pending.pop()) {
      if (!reachable.has(sha)) {
        reachable.add(sha)
        pending.push(...(parentsOf.get(sha) ?? []))
      }
    }
    return reachable
  }
  const held = reachableFrom([headSha])
  const shown = reachableFrom(
    [...localBranches, ...remoteBranches].map(({ tip }) => tip)
  )
  const candidates = commits.filter(
    ({ sha, parents }) =>
      shown.has(sha) && !held.has(sha) && parents.length === 1
  )
  const current =
    candidates.find(({ files }) =>
      files.some(({ path }) => path === "package.json")
    ) ?? candidates[0]
  if (current === undefined) {
    throw new Error("The mock found no commit to stop a cherry-pick on")
  }
  return {
    kind: "cherry-pick",
    originalHead: headSha,
    current: current.sha,
    remaining: [],
    recordOrigin: false,
  }
}

const CLEAN: MockWorkingCopySeed = { staged: [], unstaged: [], conflicted: [] }

/** A working-copy change, with a plausible diff for its status. */
function pending(
  random: Random,
  status: MockChangeStatus,
  path: string,
  oldPath: string | null = null
): MockChange {
  const { diff } = changed(
    random,
    status === "untracked" ? "added" : status,
    path
  )
  return { status, path, oldPath, diff }
}

/**
 * The working copy a repository starts with: `canopee` shows every kind of
 * change (a partly staged file, a rename, a binary, untracked files with
 * awkward names), `lanterne` unmerged files beside a staged one.
 */
function workingCopyOf(name: string): MockWorkingCopySeed {
  const random = seededRandom(seedOf(`${name}:working-copy`))
  switch (name) {
    case "canopee":
      return {
        staged: [
          pending(random, "modified", "src/app/app-layout.tsx"),
          pending(random, "added", "src/modules/onglets/tab-strip.tsx"),
          pending(
            random,
            "renamed",
            "src/shared/format-date.ts",
            "src/lib/dates.ts"
          ),
        ],
        unstaged: [
          pending(random, "modified", "src/app/app-layout.tsx"),
          pending(random, "modified", "src/shared/ui/i18n/locales/fr.json"),
          pending(random, "deleted", "src/styles/onglets-legacy.css"),
          {
            status: "modified",
            path: "public/logo.png",
            oldPath: null,
            diff: { kind: "binary" },
          },
          pending(random, "untracked", "notes/idées à trier.md"),
          pending(random, "untracked", "scripts/release check.sh"),
        ],
        conflicted: [],
      }
    case "lanterne":
      return {
        staged: [pending(random, "modified", "README.md")],
        unstaged: [],
        conflicted: [
          { path: "package.json", kind: "both-modified" },
          { path: "src/app/app-toolbar.tsx", kind: "both-modified" },
          { path: "docs/guide-en.md", kind: "added-by-them" },
        ],
      }
    default:
      return CLEAN
  }
}

/**
 * Where a seeded repository's HEAD ends: on `develop`, detached a few dozen
 * commits back, or on a feature branch already merged, kept as its author
 * left it.
 */
type SeededHead =
  | { readonly kind: "develop" }
  | { readonly kind: "detached" }
  | { readonly kind: "merged-feature"; readonly name: string }

const DEVELOP: SeededHead = { kind: "develop" }

const HEADS_BY_NAME = new Map<string, SeededHead>([
  ["lanterne", { kind: "detached" }],
  ["canopee", { kind: "merged-feature", name: "feat/onglets" }],
])

/** Repositories made locally and never pushed anywhere. */
const LOCAL_ONLY: ReadonlySet<string> = new Set(["atelier"])

function withoutRemotes<
  Seed extends Omit<
    MockRepositorySeed,
    "workingCopy" | "operation" | "stashes"
  >,
>(seed: Seed): Seed {
  return {
    ...seed,
    localBranches: seed.localBranches.map((branch) => ({
      ...branch,
      upstream: null,
    })),
    remoteBranches: [],
    remotes: [],
    remoteTags: [],
    remoteNames: [],
  }
}

/** How far back a detached HEAD sits. */
const DETACHED_DEPTH = 40

const EMPTY_SEED: Omit<
  MockRepositorySeed,
  "workingCopy" | "operation" | "stashes"
> = {
  commits: [],
  head: { kind: "unborn", branch: "main" },
  localBranches: [],
  remoteBranches: [],
  tags: [],
  remotes: [],
  remoteTags: [],
  remoteNames: [],
}

interface Branch {
  readonly name: string
  tip: string
  remaining: number
}

/**
 * A team's months of work: features branch off `develop`, interleave and
 * merge back; every few merges `develop` is released into `main` and
 * tagged; one octopus merge lands three documentation branches at once.
 * Some branches stay open, ahead of or behind their remote; one exists only
 * on the remote.
 */
function simulateHistory(
  seed: number,
  seededHead: SeededHead
): Omit<MockRepositorySeed, "workingCopy" | "operation" | "stashes"> {
  const random = seededRandom(seed)
  const created: MockCommit[] = []
  const tags: MockTag[] = []
  let time = EPOCH_SECONDS
  let featureCommits = 0
  let specialsUsed = 0

  const commit = (
    subject: string,
    parents: readonly string[],
    options: {
      readonly files?: readonly MockFile[]
      readonly committer?: Omit<MockSignature, "date">
    } = {}
  ): string => {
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
  const featureCommit = (branch: Branch): string => {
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
  tags.push({ name: "v0.1.0", target: main })
  let develop = main
  let merged = 0
  const open: Branch[] = []
  // The last tip of each merged branch, for a HEAD left on one.
  const mergedTips = new Map<string, string>()

  const finish = (branch: Branch) => {
    mergedTips.set(branch.name, branch.tip)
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
  const remotes: MockRemoteBranch[] = [
    { remote: ORIGIN, name: "main", tip: main },
  ]
  const locals: MockLocalBranch[] = [
    { name: "main", tip: main, upstream: { remote: ORIGIN, name: "main" } },
  ]
  if (behind !== undefined) {
    locals.push({
      name: behind.name,
      tip: behind.tip,
      upstream: { remote: ORIGIN, name: behind.name },
    })
    let remoteTip = behind.tip
    for (let extra = 0; extra < 2; extra += 1) {
      remoteTip = featureCommit({ ...behind, tip: remoteTip })
    }
    remotes.push({ remote: ORIGIN, name: behind.name, tip: remoteTip })
  }
  if (ahead !== undefined) {
    remotes.push({ remote: ORIGIN, name: ahead.name, tip: ahead.tip })
    ahead.tip = featureCommit(ahead)
    locals.push({
      name: ahead.name,
      tip: ahead.tip,
      upstream: { remote: ORIGIN, name: ahead.name },
    })
  }
  let exported = develop
  for (let extra = 0; extra < 2; extra += 1) {
    exported = commit(`${random.pick(VERBS)} the export`, [exported])
  }
  remotes.push({ remote: ORIGIN, name: "feat/export-pdf", tip: exported })
  remotes.push({ remote: ORIGIN, name: "develop", tip: develop })
  // Every release tag was pushed; this one, made where origin/develop is,
  // never was. Not on HEAD's tip: dropping that commit would leave it in
  // the graph, held by the tag.
  const remoteTags = tags.map((tag) => ({ ...tag, remote: ORIGIN }))
  tags.push({ name: MOCK_LOCAL_ONLY_TAG, target: develop })
  // Local develop is ahead of origin/develop.
  for (let extra = 0; extra < 2; extra += 1) {
    develop = commit(`${random.pick(VERBS)} ${random.pick(TOPICS)}`, [develop])
  }
  locals.push({
    name: "develop",
    tip: develop,
    upstream: { remote: ORIGIN, name: "develop" },
  })

  // A merged fix kept locally, whose remote branch was deleted after the
  // merge and pruned by a fetch: its upstream is gone.
  const pruned = [...mergedTips].find(
    ([name]) =>
      name.startsWith("fix/") &&
      !(seededHead.kind === "merged-feature" && seededHead.name === name)
  )
  if (pruned !== undefined) {
    const [name, tip] = pruned
    locals.push({ name, tip, upstream: { remote: ORIGIN, name } })
  }

  // What others pushed since the last fetch, so a fetch brings something:
  // more work on the remote-only branch, and a commit on the branch that is
  // ahead, so pushing it is rejected until it is pulled or forced.
  const server = new Map(remotes.map((branch) => [branch.name, branch]))
  const pushedByOthers = (name: string) => {
    const known = server.get(name)
    if (known !== undefined) {
      const tip = commit(`${random.pick(VERBS)} ${random.pick(TOPICS)}`, [
        known.tip,
      ])
      server.set(name, { ...known, tip })
    }
  }
  pushedByOthers("feat/export-pdf")
  if (ahead !== undefined) {
    pushedByOthers(ahead.name)
  }

  const commits = [...created].reverse()
  const head = headOf(seededHead, commits, mergedTips, (branch) => {
    const remote = { remote: ORIGIN, name: branch.name, tip: branch.tip }
    locals.push(branch)
    remotes.push(remote)
    server.set(branch.name, remote)
  })
  return {
    commits,
    head,
    localBranches: locals,
    remoteBranches: remotes,
    tags,
    remotes: [...server.values()],
    remoteTags,
    remoteNames: [ORIGIN],
  }
}

/**
 * Where HEAD ends. A merged feature branch it is left on comes back, with
 * its remote branch, through `keep`.
 */
function headOf(
  seededHead: SeededHead,
  commits: readonly MockCommit[],
  mergedTips: ReadonlyMap<string, string>,
  keep: (branch: MockLocalBranch) => void
): MockHead {
  switch (seededHead.kind) {
    case "develop":
      return { kind: "branch", name: "develop" }
    case "detached": {
      const sha = commits[DETACHED_DEPTH]?.sha
      return sha === undefined
        ? { kind: "branch", name: "develop" }
        : { kind: "detached", sha }
    }
    case "merged-feature": {
      const { name } = seededHead
      const tip = mergedTips.get(name)
      if (tip === undefined) {
        throw new Error(`The mock merged no branch ${name}`)
      }
      keep({ name, tip, upstream: { remote: ORIGIN, name } })
      return { kind: "branch", name }
    }
    default:
      return assertNever(seededHead)
  }
}

/** A stable, well-formed id for the `index`th commit of a repository. */
function shaOf(seed: number, index: number): string {
  const random = seededRandom(seed ^ Math.imul(index + 1, 2654435761))
  return Array.from({ length: 5 }, () =>
    Math.floor(random.next() * 2 ** 32)
      .toString(16)
      .padStart(8, "0")
  ).join("")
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
  status: MockFileStatus,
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

function binary(status: MockFileStatus, path: string): MockFile {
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
    (_, index): MockDiffLine => ({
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
  status: MockFileStatus,
  lineCount = random.between(4, 40)
): TextDiff {
  if (lineCount === 0) {
    return { kind: "text", hunks: [], truncated: false }
  }
  switch (status) {
    case "added":
    case "copied": {
      const lines = codeLines(random, lineCount).map(
        (content, index): MockDiffLine => ({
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
        (content, index): MockDiffLine => ({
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
function modifiedHunks(random: Random, count: number): MockDiffHunk[] {
  let oldLine = random.between(1, 20)
  let newLine = oldLine
  return Array.from({ length: count }, () => {
    const deleted = random.between(0, 4)
    const added = random.between(deleted === 0 ? 1 : 0, 6)
    const lines: MockDiffLine[] = []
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

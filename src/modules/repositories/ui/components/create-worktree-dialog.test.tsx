import { fireEvent, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it } from "vitest"

import type { Result } from "@/shared/domain"
import type { MockEnvironment } from "@/shared/infrastructure/mock/mock-environment"
import type { MockCommit } from "@/shared/infrastructure/mock/mock-git-types"
import { giveElementsASize } from "@/test/history"
import { instantMocks, renderApp } from "@/test/render-app"
import { instantRepositories, known } from "@/test/repositories"

import type {
  WorktreeFailure,
  Worktrees,
} from "../../application/ports/worktrees"
import type { RepositoryPath } from "../../domain/path"
import type { Repository } from "../../domain/repository"
import type { WorktreeRequest } from "../../domain/worktree"
import { MOCK_REPOSITORIES } from "../../infrastructure/mock/mock-machine"

const { gitzourite } = MOCK_REPOSITORIES

/** Work trees whose adds wait until the test lets them through. */
class GatedWorktrees implements Worktrees {
  readonly requests: WorktreeRequest[] = []
  readonly #gate: Promise<void>
  letThrough: () => void = () => undefined

  constructor() {
    this.#gate = new Promise((resolve) => {
      this.letThrough = resolve
    })
  }

  list(repository: RepositoryPath) {
    return Promise.resolve([{ path: repository, branch: null }])
  }

  async add(
    request: WorktreeRequest
  ): Promise<Result<Repository, WorktreeFailure>> {
    this.requests.push(request)
    await this.#gate
    return { ok: false, error: { kind: "destination-exists", details: null } }
  }
}

async function graph(): Promise<HTMLElement> {
  return screen.findByRole("listbox", { name: "Historique des commits" })
}

async function rowOf(commit: MockCommit): Promise<HTMLElement> {
  const list = await graph()
  return waitFor(() => {
    const row = within(list)
      .getAllByRole("option")
      .find((candidate) =>
        candidate.textContent.includes(commit.sha.slice(0, 7))
      )
    if (row === undefined) throw new Error(`no row yet: ${commit.subject}`)
    return row
  })
}

/** HEAD's commit, with a branch `feat/libre` there, checked out nowhere. */
function setUp(
  worktrees: Worktrees | null = null,
  mocks: MockEnvironment = instantMocks()
): MockCommit {
  const repository = mocks.world.repository(gitzourite.path)
  const head = repository.commits.find(({ sha }) => sha === repository.headSha)
  if (head === undefined) throw new Error("fixture")
  repository.setLocalBranch({
    name: "feat/libre",
    tip: head.sha,
    upstream: null,
  })
  giveElementsASize()
  renderApp(
    "/",
    {
      repositories: {
        ...instantRepositories({
          kept: {
            tabs: [known(gitzourite)],
            activePath: gitzourite.path,
            recents: [],
          },
        }),
        ...(worktrees === null ? {} : { worktrees }),
      },
    },
    mocks
  )
  return head
}

/** Chooses `entry` of the worktree submenu of `commit`, then the dialog. */
async function openDialog(
  commit: MockCommit,
  entry: string
): Promise<HTMLElement> {
  fireEvent.contextMenu(await rowOf(commit))
  const menu = await screen.findByRole("menu", {
    name: `Actions sur le commit ${commit.sha.slice(0, 7)}`,
  })
  within(menu)
    .getByRole("menuitem", { name: "Créer un worktree depuis" })
    .focus()
  await userEvent.keyboard("{ArrowRight}")
  const submenu = await screen.findByRole("menu", {
    name: "Créer un worktree depuis",
  })
  await userEvent.click(within(submenu).getByRole("menuitem", { name: entry }))
  return screen.findByRole("dialog", { name: "Créer un worktree" })
}

describe("CreateWorktreeDialog", () => {
  it("offers a folder beside the repository, named after the commit", async () => {
    const head = setUp()
    const short = head.sha.slice(0, 7)

    const dialog = await openDialog(head, "Ce commit (HEAD détachée)")

    expect(within(dialog).getByLabelText("Dossier parent")).toHaveValue(
      "/Users/vous/Projets"
    )
    expect(within(dialog).getByLabelText("Nom du dossier")).toHaveValue(
      `gitzourite-${short}`
    )
    expect(
      within(dialog).getByText(
        `Le worktree sera créé dans /Users/vous/Projets/gitzourite-${short}`
      )
    ).toBeInTheDocument()
  })

  it("creates the worktree on a branch, then opens it in a tab and shows it", async () => {
    const head = setUp()

    const dialog = await openDialog(head, "feat/libre")
    expect(within(dialog).getByLabelText("Nom du dossier")).toHaveValue(
      "gitzourite-feat-libre"
    )
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Créer le worktree" })
    )

    expect(
      await screen.findByRole("tab", {
        name: "gitzourite-feat-libre",
        selected: true,
      })
    ).toBeInTheDocument()
    expect(
      await screen.findByText(
        "Worktree « gitzourite-feat-libre » créé et ouvert"
      )
    ).toBeInTheDocument()
    expect(
      screen.queryByRole("dialog", { name: "Créer un worktree" })
    ).not.toBeInTheDocument()
    const toolbar = screen.getByRole("toolbar", { name: "Actions du dépôt" })
    expect(
      await within(toolbar).findByRole("button", { name: "feat/libre" })
    ).toBeInTheDocument()
  })

  it("names a new branch, checked against git's rules, the folder following it", async () => {
    const mocks = instantMocks()
    const head = setUp(null, mocks)

    const dialog = await openDialog(head, "Nouvelle branche ici…")
    const name = within(dialog).getByLabelText("Nom de la nouvelle branche")
    await userEvent.type(name, "feat/a..b")

    expect(
      await within(dialog).findByText("Le nom ne peut pas contenir « .. ».")
    ).toBeInTheDocument()

    await userEvent.clear(name)
    await userEvent.type(name, "feat/arbre")
    expect(within(dialog).getByLabelText("Nom du dossier")).toHaveValue(
      "gitzourite-feat-arbre"
    )
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Créer le worktree" })
    )

    expect(
      await screen.findByRole("tab", {
        name: "gitzourite-feat-arbre",
        selected: true,
      })
    ).toBeInTheDocument()
    expect(
      mocks.world.repository(gitzourite.path).localBranch("feat/arbre")?.tip
    ).toBe(head.sha)
  })

  it("keeps a folder name typed by hand, and says what git refused", async () => {
    const head = setUp()

    const dialog = await openDialog(head, "Ce commit (HEAD détachée)")
    const folder = within(dialog).getByLabelText("Nom du dossier")
    await userEvent.clear(folder)
    await userEvent.type(folder, "canopee")
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Créer le worktree" })
    )

    expect(
      await within(dialog).findByText(
        "/Users/vous/Projets/canopee existe déjà et n’est pas un dossier vide."
      )
    ).toBeInTheDocument()
    expect(folder).toHaveValue("canopee")
  })

  it("says what a field lacks, and sends nothing", async () => {
    const worktrees = new GatedWorktrees()
    const head = setUp(worktrees)

    const dialog = await openDialog(head, "Nouvelle branche ici…")
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Créer le worktree" })
    )

    expect(
      await within(dialog).findByText("Indiquez un nom.")
    ).toBeInTheDocument()
    expect(
      within(dialog).getByText("Indiquez le nom du dossier.")
    ).toBeInTheDocument()
    expect(worktrees.requests).toEqual([])
  })

  it("shows it runs, and cannot be sent twice nor closed meanwhile", async () => {
    const worktrees = new GatedWorktrees()
    const head = setUp(worktrees)

    const dialog = await openDialog(head, "Ce commit (HEAD détachée)")
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Créer le worktree" })
    )

    const running = await within(dialog).findByRole("button", {
      name: "Création…",
    })
    expect(running).toBeDisabled()
    expect(within(dialog).getByRole("status")).toHaveTextContent(
      "Création du worktree"
    )
    await userEvent.keyboard("{Escape}")
    expect(dialog).toBeInTheDocument()
    expect(worktrees.requests).toEqual([
      {
        repository: gitzourite.path,
        destination: `/Users/vous/Projets/gitzourite-${head.sha.slice(0, 7)}`,
        start: { kind: "detached", commit: head.sha },
      },
    ])

    worktrees.letThrough()

    expect(
      await within(dialog).findByRole("button", { name: "Créer le worktree" })
    ).toBeEnabled()
  })
})

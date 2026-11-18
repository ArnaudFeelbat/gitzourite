import { screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it } from "vitest"

import { GatewayError } from "@/shared/application"
import type { Result } from "@/shared/domain"
import { renderApp } from "@/test/render-app"
import { instantRepositories } from "@/test/repositories"

import type {
  CloneFailure,
  CloneRequest,
  RepositoryLocator,
} from "../../application/ports/repository-locator"
import type { FolderPath } from "../../domain/path"
import type { Repository } from "../../domain/repository"
import { instantClock } from "@/shared/infrastructure/mock/mock-clock"
import { MockGitWorld } from "@/shared/infrastructure/mock/mock-git-world"

import { MockMachine } from "../../infrastructure/mock/mock-machine"
import { MockRepositoryLocator } from "../../infrastructure/mock/mock-repository-locator"

/** A locator whose clones wait until the test lets them through. */
class GatedLocator implements RepositoryLocator {
  readonly #inner = new MockRepositoryLocator(
    new MockMachine(),
    new MockGitWorld(),
    instantClock
  )
  readonly #gate: Promise<void>
  letThrough: () => void = () => undefined

  constructor() {
    this.#gate = new Promise((resolve) => {
      this.letThrough = resolve
    })
  }

  inspect(folder: FolderPath) {
    return this.#inner.inspect(folder)
  }

  async clone(
    request: CloneRequest
  ): Promise<Result<Repository, CloneFailure>> {
    await this.#gate
    return this.#inner.clone(request)
  }
}

async function openCloneDialog(): Promise<HTMLElement> {
  await userEvent.click(
    await screen.findByRole("button", { name: "Cloner un dépôt" })
  )
  return screen.findByRole("dialog", { name: "Cloner un dépôt" })
}

/** Fills the URL and picks the mock's destination folder. */
async function fillIn(dialog: HTMLElement, url: string): Promise<void> {
  await userEvent.type(within(dialog).getByLabelText("URL du dépôt"), url)
  await userEvent.click(
    within(dialog).getByRole("button", { name: "Choisir…" })
  )
  await waitFor(() => {
    expect(within(dialog).getByLabelText("Dossier de destination")).toHaveValue(
      "/Users/vous/Projets"
    )
  })
}

describe("CloneDialog", () => {
  it("says what each field lacks", async () => {
    renderApp()
    const dialog = await openCloneDialog()

    await userEvent.click(
      within(dialog).getByRole("button", { name: "Cloner" })
    )

    expect(
      await within(dialog).findByText("Indiquez l’URL du dépôt.")
    ).toBeInTheDocument()
    expect(
      within(dialog).getByText(
        "Choisissez le dossier qui accueillera le clone."
      )
    ).toBeInTheDocument()
    expect(
      within(dialog).getByText("Indiquez le nom du dossier.")
    ).toBeInTheDocument()
  })

  it("refuses a URL that is neither https nor ssh", async () => {
    renderApp()
    const dialog = await openCloneDialog()

    await fillIn(dialog, "github.com/feelbat/foret")
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Cloner" })
    )

    expect(
      await within(dialog).findByText(
        "Utilisez une URL https:// ou ssh, comme git@github.com:propriétaire/dépôt.git."
      )
    ).toBeInTheDocument()
  })

  it("names the folder after the URL until the name is typed by hand", async () => {
    renderApp()
    const dialog = await openCloneDialog()
    const url = within(dialog).getByLabelText("URL du dépôt")
    const name = within(dialog).getByLabelText("Nom du dossier")

    await userEvent.type(url, "git@github.com:feelbat/foret.git")
    expect(name).toHaveValue("foret")

    await userEvent.clear(name)
    await userEvent.type(name, "foret-2")
    await userEvent.type(url, "x")

    expect(name).toHaveValue("foret-2")
  })

  it("shows the clone running, refuses a second one, then opens it in a tab", async () => {
    const locator = new GatedLocator()
    renderApp("/", { repositories: { ...instantRepositories(), locator } })
    const dialog = await openCloneDialog()
    await fillIn(dialog, "https://github.com/feelbat/foret.git")

    await userEvent.click(
      within(dialog).getByRole("button", { name: "Cloner" })
    )

    expect(await within(dialog).findByRole("status")).toHaveTextContent(
      "Clonage en cours : Git copie le dépôt…"
    )
    expect(
      within(dialog).getByRole("button", { name: "Clonage…" })
    ).toBeDisabled()
    expect(
      within(dialog).getByRole("button", { name: "Annuler" })
    ).toBeDisabled()
    await userEvent.keyboard("{Escape}")
    expect(
      screen.getByRole("dialog", { name: "Cloner un dépôt" })
    ).toBeInTheDocument()

    locator.letThrough()

    expect(
      await screen.findByRole("tab", { name: "foret", selected: true })
    ).toBeInTheDocument()
    await waitFor(() => {
      expect(
        screen.queryByRole("dialog", { name: "Cloner un dépôt" })
      ).not.toBeInTheDocument()
    })
  })

  it("explains a refused access, with git's words in the details", async () => {
    renderApp()
    const dialog = await openCloneDialog()
    await fillIn(dialog, "https://github.com/feelbat/prive.git")

    await userEvent.click(
      within(dialog).getByRole("button", { name: "Cloner" })
    )

    const alert = await within(dialog).findByRole("alert")
    expect(alert).toHaveTextContent(
      "L’accès à ce dépôt a été refusé. Vérifiez votre clé SSH ou vos identifiants Git."
    )
    await userEvent.click(
      within(alert).getByRole("button", { name: "Détails" })
    )
    expect(
      await within(alert).findByText(/fatal: Authentication failed/)
    ).toBeInTheDocument()
    expect(screen.queryByRole("tab")).not.toBeInTheDocument()
  })

  it("names the destination that is already taken", async () => {
    renderApp()
    const dialog = await openCloneDialog()
    await fillIn(dialog, "https://github.com/feelbat/canopee.git")

    await userEvent.click(
      within(dialog).getByRole("button", { name: "Cloner" })
    )

    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      "/Users/vous/Projets/canopee existe déjà et n’est pas vide."
    )
  })

  it("explains a failure git did not foresee, with its words", async () => {
    const locator = new MockRepositoryLocator(
      new MockMachine(),
      new MockGitWorld(),
      instantClock
    )
    locator.clone = () =>
      Promise.reject(
        new GatewayError("failed", { details: "fatal: index-pack failed" })
      )
    renderApp("/", { repositories: { ...instantRepositories(), locator } })
    const dialog = await openCloneDialog()
    await fillIn(dialog, "https://github.com/feelbat/foret.git")

    await userEvent.click(
      within(dialog).getByRole("button", { name: "Cloner" })
    )

    const alert = await within(dialog).findByRole("alert")
    expect(alert).toHaveTextContent(
      "Git a échoué. Les détails disent pourquoi."
    )
    await userEvent.click(
      within(alert).getByRole("button", { name: "Détails" })
    )
    expect(
      await within(alert).findByText("fatal: index-pack failed")
    ).toBeInTheDocument()
  })

  it("opens from the palette and from the toolbar's menu", async () => {
    renderApp()
    await screen.findByRole("heading", { name: "Aucun dépôt ouvert" })

    await userEvent.keyboard("{Meta>}k{/Meta}")
    await userEvent.click(
      await screen.findByRole("option", { name: "Cloner un dépôt" })
    )
    expect(
      await screen.findByRole("dialog", { name: "Cloner un dépôt" })
    ).toBeInTheDocument()
    await userEvent.click(screen.getByRole("button", { name: "Annuler" }))
    await waitFor(() => {
      expect(
        screen.queryByRole("dialog", { name: "Cloner un dépôt" })
      ).not.toBeInTheDocument()
    })

    // From the keyboard: see repository-selector.test.tsx.
    screen.getByRole("button", { name: "Aucun dépôt" }).focus()
    await userEvent.keyboard("{Enter}")
    await userEvent.click(
      await screen.findByRole("menuitem", { name: "Cloner un dépôt…" })
    )

    expect(
      await screen.findByRole("dialog", { name: "Cloner un dépôt" })
    ).toBeInTheDocument()
  })
})

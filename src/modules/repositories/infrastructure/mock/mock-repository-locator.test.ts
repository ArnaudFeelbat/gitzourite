import { describe, expect, it } from "vitest"

import { instantClock } from "@/shared/infrastructure/mock/mock-clock"
import { MockGitWorld } from "@/shared/infrastructure/mock/mock-git-world"

import { describeRepositoryLocatorContract } from "../../application/ports/repository-locator.contract"
import { parseCloneUrl, type CloneUrl } from "../../domain/clone-url"
import { parseFolderPath, type FolderPath } from "../../domain/path"
import {
  MOCK_GONE_REPOSITORY,
  MOCK_PROJECTS,
  MOCK_REPOSITORIES,
  MockMachine,
} from "./mock-machine"
import { MockRepositoryLocator } from "./mock-repository-locator"

function folder(text: string): FolderPath {
  const parsed = parseFolderPath(text)
  if (parsed === null) throw new Error("fixture")
  return parsed
}

function url(text: string): CloneUrl {
  const parsed = parseCloneUrl(text)
  if (!parsed.ok) throw new Error("fixture")
  return parsed.value.url
}

function locator(): MockRepositoryLocator {
  return new MockRepositoryLocator(
    new MockMachine(),
    new MockGitWorld(),
    instantClock
  )
}

describeRepositoryLocatorContract(() => ({
  locator: locator(),
  repository: {
    ...MOCK_REPOSITORIES.canopee,
    head: { kind: "branch", name: "feat/onglets" },
  },
  subfolder: folder(`${MOCK_REPOSITORIES.canopee.path}/src/components`),
  outside: folder("/Users/vous/Documents"),
  missing: folder(MOCK_GONE_REPOSITORY.path),
  cloneable: url("https://github.com/feelbat/foret.git"),
  freeDestination: folder(`${MOCK_PROJECTS}/foret`),
  occupiedDestination: MOCK_PROJECTS,
}))

describe("MockRepositoryLocator", () => {
  it("describes a detached HEAD and an unborn branch", async () => {
    const mock = locator()

    expect(
      await mock.inspect(folder(MOCK_REPOSITORIES.lanterne.path))
    ).toMatchObject({ ok: true, value: { head: { kind: "detached" } } })
    expect(
      await mock.inspect(folder(MOCK_REPOSITORIES.brouillon.path))
    ).toMatchObject({
      ok: true,
      value: { head: { kind: "unborn", branch: "main" } },
    })
  })

  it("refuses to clone into a folder an earlier clone took", async () => {
    const mock = locator()
    const request = {
      url: url("https://github.com/feelbat/foret.git"),
      destination: folder(`${MOCK_PROJECTS}/foret`),
    }

    await mock.clone(request)

    expect(await mock.clone(request)).toMatchObject({
      ok: false,
      error: { kind: "destination-exists" },
    })
  })

  it.each([
    ["https://github.com/feelbat/prive.git", "auth-failed"],
    ["git@introuvable.example:feelbat/foret.git", "network"],
    ["https://github.com/feelbat/inexistant.git", "invalid-url"],
  ] as const)(
    "fails to clone %s with %s and git's words",
    async (text, kind) => {
      const cloned = await locator().clone({
        url: url(text),
        destination: folder(`${MOCK_PROJECTS}/nouveau`),
      })

      expect(cloned).toMatchObject({
        ok: false,
        error: { kind, details: expect.stringContaining("fatal:") as unknown },
      })
    }
  )

  it("takes the time it is given", async () => {
    const waits: number[] = []
    const mock = new MockRepositoryLocator(
      new MockMachine(),
      new MockGitWorld(),
      {
        sleep: (milliseconds) => {
          waits.push(milliseconds)
          return Promise.resolve()
        },
      },
      { inspect: 10, clone: 20 }
    )

    await mock.inspect(MOCK_PROJECTS)
    await mock.clone({
      url: url("https://github.com/feelbat/foret.git"),
      destination: folder(`${MOCK_PROJECTS}/foret`),
    })

    expect(waits).toEqual([10, 20])
  })
})

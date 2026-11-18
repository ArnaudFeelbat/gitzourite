import { repositoryNameOf } from "./mock-seed"

/**
 * Every network command of this fictional repository (fetch, push, pull)
 * finds no network, so that failure can be tried in `pnpm dev`.
 */
const MOCK_OFFLINE_REPOSITORY = "lanterne"

/** Whether every network command of the repository at `path` fails. */
export function isOffline(path: string): boolean {
  return repositoryNameOf(path) === MOCK_OFFLINE_REPOSITORY
}

/** What git prints when the host of `remote` cannot be reached. */
export function offlineDetails(remote: string): string {
  return `fatal: unable to access 'https://github.com/vous/${remote}.git/': Could not resolve host: github.com`
}

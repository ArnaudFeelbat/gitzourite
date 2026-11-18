import type { RepositoryPath } from "@/modules/repositories"

/** Ends a watch; never rejects for a watch already ended. */
export type StopWatching = () => Promise<void>

/**
 * Says when a repository changed outside the app: a file saved in an
 * editor, a commit made in a terminal. Bursts of changes come as one call.
 */
export interface RepositoryWatcher {
  /**
   * Calls `onChange` after each change of `repository` until stopped.
   * Rejects with a GatewayError when the repository cannot be watched.
   */
  watch(repository: RepositoryPath, onChange: () => void): Promise<StopWatching>
}

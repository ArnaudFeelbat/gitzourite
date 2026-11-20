/**
 * Why the working copy's changes were not discarded: a hard reset would end
 * what is in progress half-way, which its own abort does properly.
 */
export type DiscardFailure =
  /** A merge, a cherry-pick, a rebase or a revert is stopped in progress. */
  | { readonly kind: "operation-in-progress" }
  /** Files are left unmerged, with no operation to continue. */
  | { readonly kind: "unmerged-files" }

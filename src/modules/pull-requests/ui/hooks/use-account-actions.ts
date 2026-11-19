import { createContext, useContext } from "react"

/**
 * What the sidebar section and the palette share of the GitHub account:
 * the window's one "Connect to GitHub" dialog, and its one confirmation
 * before forgetting the saved token. The keyboard goes back to `opener`
 * once either closes (null: where it was), since a click does not focus a
 * button in every webview.
 */
export interface AccountActions {
  readonly connect: (opener: HTMLElement | null) => void
  readonly forget: (opener: HTMLElement | null) => void
}

// The provider is in components/pull-requests-provider.tsx, so that each
// file exports either components or hooks, which Fast Refresh needs.
export const AccountActionsContext = createContext<AccountActions | null>(null)

export function useAccountActions(): AccountActions {
  const actions = useContext(AccountActionsContext)
  if (actions === null) {
    throw new Error(
      "useAccountActions must be used inside <PullRequestsProvider>"
    )
  }
  return actions
}

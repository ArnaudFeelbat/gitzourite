import { createContext, useContext, type RefObject } from "react"

/**
 * The sidebar's pull requests section, so the palette can hand it the
 * keyboard. The provider is in components/pull-requests-provider.tsx.
 */
export const ListSectionContext =
  createContext<RefObject<HTMLElement | null> | null>(null)

export function useListSection(): RefObject<HTMLElement | null> {
  const section = useContext(ListSectionContext)
  if (section === null) {
    throw new Error("useListSection must be used inside <PullRequestsProvider>")
  }
  return section
}

/**
 * Hands the section the keyboard: the pull request the list's Tab stops
 * on, or the section itself when it lists none.
 */
export function focusListSection(section: HTMLElement): void {
  const stop = section.querySelector<HTMLElement>("[data-list-stop]")
  ;(stop ?? section).focus()
}

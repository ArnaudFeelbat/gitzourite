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
 * Whether the section shows its body or only its heading. Held by the
 * provider, so the palette can open a folded section before focusing it.
 */
export interface ListExpansion {
  readonly expanded: boolean
  readonly setExpanded: (expanded: boolean) => void
}

export const ListExpansionContext = createContext<ListExpansion | null>(null)

export function useListExpansion(): ListExpansion {
  const expansion = useContext(ListExpansionContext)
  if (expansion === null) {
    throw new Error(
      "useListExpansion must be used inside <PullRequestsProvider>"
    )
  }
  return expansion
}

/**
 * Hands the section the keyboard: the pull request the list's Tab stops
 * on, or the section itself when it lists none.
 */
export function focusListSection(section: HTMLElement): void {
  const stop = section.querySelector<HTMLElement>("[data-list-stop]")
  ;(stop ?? section).focus()
}

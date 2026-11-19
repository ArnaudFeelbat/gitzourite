import { useRef, type ReactNode } from "react"

import { ListSectionContext } from "../hooks/use-list-focus"

/** What the sidebar section and the palette entries share: the section. */
export function PullRequestsProvider({
  children,
}: {
  readonly children: ReactNode
}) {
  const section = useRef<HTMLElement>(null)
  return <ListSectionContext value={section}>{children}</ListSectionContext>
}

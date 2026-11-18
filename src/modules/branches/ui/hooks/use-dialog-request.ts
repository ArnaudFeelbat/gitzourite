import { useState } from "react"

import type { RepositoryPath } from "@/modules/repositories"

/** What an operation works on: the repository shown when it was asked. */
export interface OnRepository<Subject> {
  readonly repository: RepositoryPath
  readonly subject: Subject
}

/** A dialog's request, and whether it shows. */
export interface DialogRequest<Request> {
  readonly open: boolean
  /**
   * Kept once the dialog closes, so its text stays while it animates out.
   * Null only before the first request.
   */
  readonly request: Request | null
  readonly show: (request: Request) => void
  readonly close: () => void
}

export function useDialogRequest<Request>(): DialogRequest<Request> {
  const [state, setState] = useState<{
    readonly open: boolean
    readonly request: Request | null
  }>({ open: false, request: null })
  return {
    ...state,
    show: (request) => {
      setState({ open: true, request })
    },
    close: () => {
      setState((current) => ({ ...current, open: false }))
    },
  }
}

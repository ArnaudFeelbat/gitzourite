import { createContext, useContext } from "react"

/**
 * A branch to check out, in plain strings: shared/ cannot name the branches
 * module's types. A remote one (`origin`, `feat/x`) is checked out through
 * the local branch tracking it, made when there is none.
 */
export type BranchCheckoutRequest =
  | { readonly kind: "local"; readonly name: string }
  | { readonly kind: "remote"; readonly remote: string; readonly name: string }

/** Checks a branch out, saying how it went as any checkout does. */
export type BranchCheckout = (branch: BranchCheckoutRequest) => void

/**
 * The branches module's checkout, for views of other modules (the graph's
 * labels): they may not import it. Null where no module provides it.
 */
export const BranchCheckoutContext = createContext<BranchCheckout | null>(null)

/** How to check a branch out; null when nothing can. */
export function useBranchCheckout(): BranchCheckout | null {
  return useContext(BranchCheckoutContext)
}

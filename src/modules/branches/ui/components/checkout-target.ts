import type { CheckoutTarget } from "../../domain/operations"
import type { BranchRow } from "./branch-tree-rows"

/** What checking a row's branch out switches to. */
export function checkoutTargetOf(row: BranchRow): CheckoutTarget {
  return row.kind === "local"
    ? { kind: "local", name: row.branch.name }
    : { kind: "remote", remote: row.branch.remote, name: row.branch.name }
}

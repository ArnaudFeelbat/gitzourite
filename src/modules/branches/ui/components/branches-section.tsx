import { SearchIcon } from "lucide-react"
import { useId, useState } from "react"
import { useTranslation } from "react-i18next"

import { useSelectCommit } from "@/modules/history"
import {
  useActiveRepository,
  useOpenWorktree,
  useWorktrees,
} from "@/modules/repositories"
import { Button } from "@/shared/ui/components/ui/button"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/shared/ui/components/ui/input-group"
import { Skeleton } from "@/shared/ui/components/ui/skeleton"

import { useBranchActions } from "../hooks/use-branch-actions"
import { useBranchList } from "../hooks/use-branches"
import {
  worktreeEntries,
  type BranchRow,
  type WorktreesState,
} from "./branch-tree-rows"
import { BranchTreeView } from "./branch-tree-view"
import { checkoutTargetOf } from "./checkout-target"

const SKELETON_ROWS = 6

/**
 * The sidebar's branches: local, then the work trees, then remote by
 * remote, filterable.
 */
export function BranchesSection() {
  const { t } = useTranslation("branches")
  const repository = useActiveRepository()
  const branches = useBranchList(repository?.path ?? null)
  const worktrees = useWorktrees(repository?.path ?? null)
  const openWorktree = useOpenWorktree()
  const actions = useBranchActions()
  const selectCommit = useSelectCommit()
  const [filter, setFilter] = useState("")
  const headingId = useId()

  const worktreesState: WorktreesState =
    worktrees.isPending || repository === null
      ? { kind: "reading" }
      : worktrees.isError
        ? { kind: "failed" }
        : {
            kind: "read",
            worktrees: worktreeEntries(worktrees.data, repository.path),
          }

  const showTip = (row: BranchRow) => {
    if (repository !== null) {
      selectCommit(repository.path, row.branch.tip)
    }
  }

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-2">
      <h2
        id={headingId}
        className="px-3 text-xs font-semibold tracking-wide text-muted-foreground uppercase"
      >
        {t("section.label")}
      </h2>
      <div className="px-2">
        <InputGroup className="h-7">
          <InputGroupAddon>
            <SearchIcon />
          </InputGroupAddon>
          <InputGroupInput
            type="search"
            aria-label={t("section.filter")}
            placeholder={t("section.filter")}
            value={filter}
            onChange={(event) => {
              setFilter(event.target.value)
            }}
            onKeyDown={(event) => {
              if (event.key === "Escape" && filter !== "") {
                event.preventDefault()
                setFilter("")
              }
            }}
          />
        </InputGroup>
      </div>
      {branches.isPending ? (
        <div
          aria-label={t("section.reading")}
          className="flex flex-col gap-1.5 px-3"
        >
          {Array.from({ length: SKELETON_ROWS }, (_, index) => (
            <Skeleton key={index} className="h-5 w-full" />
          ))}
        </div>
      ) : branches.isError ? (
        <div role="alert" className="flex flex-col items-start gap-2 px-3">
          <p className="text-muted-foreground">{t("section.failed")}</p>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              void branches.refetch()
            }}
          >
            {t("section.retry")}
          </Button>
        </div>
      ) : branches.data.local.length === 0 &&
        branches.data.remote.length === 0 ? (
        <p className="px-3 text-muted-foreground">{t("section.none")}</p>
      ) : (
        <BranchTreeView
          list={branches.data}
          worktrees={worktreesState}
          filter={filter}
          onShowTip={showTip}
          onCheckout={(row) => {
            // The branch checked out already is where a checkout would go.
            if (!(row.kind === "local" && row.branch.isHead)) {
              actions.checkout(checkoutTargetOf(row))
            }
          }}
          onOpenWorktree={openWorktree}
          onRetryWorktrees={() => {
            void worktrees.refetch()
          }}
        />
      )}
    </section>
  )
}

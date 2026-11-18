import {
  ChevronDownIcon,
  FolderGit2Icon,
  FolderDownIcon,
  FolderOpenIcon,
  HistoryIcon,
} from "lucide-react"
import { useTranslation } from "react-i18next"

import { Button } from "@/shared/ui/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from "@/shared/ui/components/ui/dropdown-menu"

import { activeTab } from "../../domain/workspace"
import { useStartClone } from "../hooks/use-start-clone"
import { useOpenRepository, useWorkspace } from "../hooks/use-workspace"

/**
 * The toolbar's repository control: the repository shown, and a menu to
 * open another one, recent or not.
 */
export function RepositorySelector() {
  const { t } = useTranslation("repositories")
  const workspace = useWorkspace()
  const open = useOpenRepository()
  const startClone = useStartClone()

  const shown = workspace.data === undefined ? null : activeTab(workspace.data)
  const recents = workspace.data?.recents ?? []

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          // Gives way first when the window is narrow; the menu lists
          // the whole names.
          <Button variant="outline" className="max-w-56 min-w-0 shrink">
            <FolderGit2Icon />
            <span className="truncate">
              {shown === null ? t("selector.none") : shown.name}
            </span>
            <ChevronDownIcon data-icon="inline-end" />
          </Button>
        }
      />
      <DropdownMenuContent className="w-72">
        <DropdownMenuGroup>
          <DropdownMenuLabel>{t("selector.recents")}</DropdownMenuLabel>
          {recents.length === 0 ? (
            <DropdownMenuItem disabled>
              {t("selector.noRecents")}
            </DropdownMenuItem>
          ) : (
            recents.map((recent) => (
              <DropdownMenuItem
                key={recent.path}
                disabled={open.isPending}
                onClick={() => {
                  open.mutate({ kind: "recent", recent })
                }}
              >
                <HistoryIcon />
                <span className="truncate">{recent.name}</span>
              </DropdownMenuItem>
            ))
          )}
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          disabled={open.isPending}
          onClick={() => {
            open.mutate({ kind: "pick" })
          }}
        >
          <FolderOpenIcon />
          {t("actions.openEllipsis")}
          {/* Only macOS is built (CLAUDE.md, Scope of V1). */}
          <DropdownMenuShortcut>⌘O</DropdownMenuShortcut>
        </DropdownMenuItem>
        <DropdownMenuItem onClick={startClone}>
          <FolderDownIcon />
          {t("actions.cloneEllipsis")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

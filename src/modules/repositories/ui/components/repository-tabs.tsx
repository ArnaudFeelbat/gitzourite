import { FolderGit2Icon, XIcon } from "lucide-react"
import { useTranslation } from "react-i18next"

import { Button } from "@/shared/ui/components/ui/button"
import { Tabs, TabsList, TabsTrigger } from "@/shared/ui/components/ui/tabs"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/shared/ui/components/ui/tooltip"

import { parseRepositoryPath } from "../../domain/path"
import {
  useCloseRepository,
  useFocusRepository,
  useWorkspace,
} from "../hooks/use-workspace"

/**
 * The open repositories, one tab each, above the toolbar as in GitKraken.
 * Nothing shows while no repository is open.
 */
export function RepositoryTabs() {
  const { t } = useTranslation("repositories")
  const workspace = useWorkspace()
  const focus = useFocusRepository()
  const close = useCloseRepository()

  const tabs = workspace.data?.tabs ?? []
  if (tabs.length === 0) {
    return null
  }

  return (
    <Tabs
      value={workspace.data?.activePath ?? null}
      onValueChange={(value: unknown) => {
        const path =
          typeof value === "string" ? parseRepositoryPath(value) : null
        if (path !== null) {
          focus(path)
        }
      }}
      className="shrink-0 border-b bg-muted/40 px-2 py-1"
    >
      <TabsList
        aria-label={t("tabs.label")}
        className="h-9 max-w-full justify-start gap-1 overflow-x-auto bg-transparent"
      >
        {tabs.map((tab) => (
          <div key={tab.path} className="group/tab flex items-center">
            <Tooltip>
              <TooltipTrigger
                render={
                  <TabsTrigger value={tab.path} className="max-w-48 pr-1">
                    <FolderGit2Icon />
                    <span className="truncate">{tab.name}</span>
                  </TabsTrigger>
                }
              />
              <TooltipContent side="bottom">{tab.path}</TooltipContent>
            </Tooltip>
            {/* Out of the tab order: Cmd+W and the palette close the tab
                shown, and a button inside each tab would double every stop. */}
            <Button
              variant="ghost"
              size="icon-xs"
              tabIndex={-1}
              aria-label={t("tabs.close", { name: tab.name })}
              onClick={() => {
                close(tab.path)
              }}
            >
              <XIcon />
            </Button>
          </div>
        ))}
      </TabsList>
    </Tabs>
  )
}

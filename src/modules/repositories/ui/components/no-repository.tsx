import {
  FolderDownIcon,
  FolderGit2Icon,
  FolderOpenIcon,
  HistoryIcon,
} from "lucide-react"
import { useId } from "react"
import { useTranslation } from "react-i18next"

import { Button } from "@/shared/ui/components/ui/button"
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/shared/ui/components/ui/empty"
import { Spinner } from "@/shared/ui/components/ui/spinner"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/shared/ui/components/ui/tooltip"

import type { KnownRepository } from "../../domain/repository"
import { useStartClone } from "../hooks/use-start-clone"
import { useOpenRepository } from "../hooks/use-workspace"

interface NoRepositoryProps {
  readonly recents: readonly KnownRepository[]
}

/** The centre panel while no repository is open: how to open one. */
export function NoRepository({ recents }: NoRepositoryProps) {
  const { t } = useTranslation("repositories")
  const open = useOpenRepository()
  const startClone = useStartClone()
  const picking = open.isPending && open.variables.kind === "pick"
  const recentsHeading = useId()

  return (
    <Empty className="h-full">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <FolderGit2Icon />
        </EmptyMedia>
        <EmptyTitle>
          <h1>{t("empty.title")}</h1>
        </EmptyTitle>
        <EmptyDescription>{t("empty.description")}</EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <div className="flex flex-wrap justify-center gap-2">
          <Button
            disabled={open.isPending}
            onClick={() => {
              open.mutate({ kind: "pick" })
            }}
          >
            {picking ? (
              <Spinner aria-label={t("actions.opening")} />
            ) : (
              <FolderOpenIcon />
            )}
            {t("actions.open")}
          </Button>
          <Button variant="outline" onClick={startClone}>
            <FolderDownIcon />
            {t("actions.clone")}
          </Button>
        </div>
        {recents.length > 0 && (
          <section
            aria-labelledby={recentsHeading}
            className="mt-4 flex w-full max-w-md flex-col gap-1 text-left"
          >
            <h2
              id={recentsHeading}
              className="px-2 text-xs font-medium text-muted-foreground"
            >
              {t("empty.recents")}
            </h2>
            <ul className="flex flex-col">
              {recents.map((recent) => (
                <li key={recent.path}>
                  <Tooltip>
                    <TooltipTrigger
                      render={
                        <Button
                          variant="ghost"
                          disabled={open.isPending}
                          className="h-auto w-full justify-start py-1.5"
                          onClick={() => {
                            open.mutate({ kind: "recent", recent })
                          }}
                        >
                          <HistoryIcon />
                          <span className="flex min-w-0 flex-col items-start">
                            <span>{recent.name}</span>
                            <span className="w-full truncate text-xs font-normal text-muted-foreground">
                              {recent.path}
                            </span>
                          </span>
                        </Button>
                      }
                    />
                    <TooltipContent>{recent.path}</TooltipContent>
                  </Tooltip>
                </li>
              ))}
            </ul>
          </section>
        )}
      </EmptyContent>
    </Empty>
  )
}

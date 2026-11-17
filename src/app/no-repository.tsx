import { FolderGit2Icon } from "lucide-react"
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

/**
 * The centre panel while no repository is open. Its action is disabled until
 * the repositories module serves it; that module will replace this screen.
 */
export function NoRepository() {
  const { t } = useTranslation()

  return (
    <Empty className="h-full">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <FolderGit2Icon />
        </EmptyMedia>
        <EmptyTitle>
          <h1>{t("noRepository.title")}</h1>
        </EmptyTitle>
        <EmptyDescription>{t("noRepository.description")}</EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Button disabled focusableWhenDisabled>
          {t("noRepository.open")}
        </Button>
      </EmptyContent>
    </Empty>
  )
}

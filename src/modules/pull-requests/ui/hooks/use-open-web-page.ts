import { useMutation } from "@tanstack/react-query"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"

import { useContainer } from "@/composition/container-context"

import { useOpenPageErrorText } from "./open-page-error-text"

/**
 * Opens `url` in the system's browser; says in a toast when it could not.
 * A second click while the first is on its way opens nothing more.
 */
export function useOpenWebPage(): (url: string) => void {
  const { pullRequests } = useContainer()
  const { t } = useTranslation("pullRequests")
  const errorText = useOpenPageErrorText()
  const opening = useMutation({
    mutationFn: (url: string) => pullRequests.webPages.open(url),
    onError: (error) => {
      toast.error(t("openPage.failed"), { description: errorText(error.kind) })
    },
  })
  return (url) => {
    if (!opening.isPending) {
      opening.mutate(url)
    }
  }
}

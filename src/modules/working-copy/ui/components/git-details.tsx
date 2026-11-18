import { ChevronRightIcon } from "lucide-react"
import { useTranslation } from "react-i18next"

import { Button } from "@/shared/ui/components/ui/button"
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/shared/ui/components/ui/collapsible"

/** Git's own words (or a hook's), folded, for whoever needs them. */
export function GitDetails({ details }: { readonly details: string }) {
  const { t } = useTranslation("workingCopy")
  return (
    <Collapsible className="w-full">
      <CollapsibleTrigger
        render={
          <Button
            variant="ghost"
            size="xs"
            className="-ml-2 text-muted-foreground data-panel-open:[&>svg]:rotate-90"
          />
        }
      >
        <ChevronRightIcon className="transition-transform" />
        {t("details")}
      </CollapsibleTrigger>
      <CollapsibleContent>
        <pre className="mt-1 max-h-40 overflow-auto rounded-md bg-muted p-2 font-mono text-xs whitespace-pre-wrap text-foreground">
          {details}
        </pre>
      </CollapsibleContent>
    </Collapsible>
  )
}

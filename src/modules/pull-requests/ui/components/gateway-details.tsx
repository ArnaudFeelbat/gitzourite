import { ChevronRightIcon } from "lucide-react"
import { useTranslation } from "react-i18next"

import { Button } from "@/shared/ui/components/ui/button"
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/shared/ui/components/ui/collapsible"

/** What GitHub or git said, for whoever needs it. */
export function GatewayDetails({ details }: { readonly details: string }) {
  const { t } = useTranslation("pullRequests")
  return (
    <Collapsible className="w-full max-w-md text-left">
      <CollapsibleTrigger
        render={
          <Button
            variant="ghost"
            size="xs"
            className="text-muted-foreground data-panel-open:[&>svg]:rotate-90"
          />
        }
      >
        <ChevronRightIcon className="transition-transform" />
        {t("screen.details")}
      </CollapsibleTrigger>
      <CollapsibleContent>
        <pre className="mt-1 max-h-40 overflow-auto rounded-md bg-muted p-2 font-mono text-xs whitespace-pre-wrap">
          {details}
        </pre>
      </CollapsibleContent>
    </Collapsible>
  )
}

import { ChevronRightIcon, CircleAlertIcon } from "lucide-react"
import { useTranslation } from "react-i18next"

import {
  Alert,
  AlertDescription,
  AlertTitle,
} from "@/shared/ui/components/ui/alert"
import { Button } from "@/shared/ui/components/ui/button"
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/shared/ui/components/ui/collapsible"

interface GitProblemProps {
  readonly title: string
  /** Git's own words, for whoever needs them. */
  readonly details: string | null
}

/** Why git refused, and its own words folded beneath, for whoever needs them. */
export function GitProblem({ title, details }: GitProblemProps) {
  const { t } = useTranslation("repositories")
  return (
    <Alert variant="destructive">
      <CircleAlertIcon />
      <AlertTitle className="whitespace-normal">{title}</AlertTitle>
      {details !== null && (
        <AlertDescription>
          <Collapsible>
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
        </AlertDescription>
      )}
    </Alert>
  )
}

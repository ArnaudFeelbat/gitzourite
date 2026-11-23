import { CircleAlertIcon } from "lucide-react"

import {
  Alert,
  AlertDescription,
  AlertTitle,
} from "@/shared/ui/components/ui/alert"

import { GitDetails } from "./git-details"

interface GitProblemProps {
  readonly title: string
  /** Git's own words, for whoever needs them. */
  readonly details: string | null
}

/** Why git refused, and its own words folded beneath, for whoever needs them. */
export function GitProblem({ title, details }: GitProblemProps) {
  return (
    <Alert variant="destructive">
      <CircleAlertIcon />
      <AlertTitle className="whitespace-normal">{title}</AlertTitle>
      {details !== null && (
        <AlertDescription>
          <GitDetails details={details} />
        </AlertDescription>
      )}
    </Alert>
  )
}

import { cn } from "@/shared/ui/lib/utils"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/shared/ui/components/ui/tooltip"

interface TruncatedTextProps {
  readonly text: string
  readonly className?: string
}

/** Text cut to its box, whose tooltip shows it whole. */
export function TruncatedText({ text, className }: TruncatedTextProps) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={<span className={cn("min-w-0 truncate", className)} />}
      >
        {text}
      </TooltipTrigger>
      <TooltipContent className="max-w-96 break-words">{text}</TooltipContent>
    </Tooltip>
  )
}

import { cn } from "@/shared/ui/lib/utils"

interface TruncatedTextProps {
  readonly text: string
  readonly className?: string
}

/** Text cut to its box, on one line; the app shows no tooltips. */
export function TruncatedText({ text, className }: TruncatedTextProps) {
  return <span className={cn("min-w-0 truncate", className)}>{text}</span>
}

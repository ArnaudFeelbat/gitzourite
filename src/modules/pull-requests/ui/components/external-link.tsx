import type { ReactNode } from "react"

import { cn } from "@/shared/ui/lib/utils"

interface ExternalLinkProps {
  readonly href: string
  readonly children: ReactNode
  readonly className?: string
  readonly "aria-label"?: string
}

/**
 * A link to a page outside the app (GitHub, a CI run), opened apart from
 * the app's own window, which must never navigate away. Without a referrer:
 * the page does not learn where the reader came from.
 */
export function ExternalLink({
  href,
  children,
  className,
  "aria-label": label,
}: ExternalLinkProps) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer noopener"
      aria-label={label}
      className={cn(
        "text-primary underline-offset-4 outline-none hover:underline focus-visible:rounded-sm focus-visible:ring-2 focus-visible:ring-ring/50",
        className
      )}
    >
      {children}
    </a>
  )
}

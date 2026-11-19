import type { ReactNode } from "react"

import { cn } from "@/shared/ui/lib/utils"

import { useOpenWebPage } from "../hooks/use-open-web-page"

interface ExternalLinkProps {
  readonly href: string
  readonly children: ReactNode
  readonly className?: string
  readonly "aria-label"?: string
}

/**
 * A link to a page outside the app (GitHub, a CI run), opened in the
 * system's browser, apart from the app's own window, which must never
 * navigate away. A real link, so it reads as one and hover shows where it
 * leads, whose click (Enter included) goes to the WebPages port instead:
 * the webview opens nothing itself. `target` and `rel` stay as a fallback,
 * so a click that ever got past would still leave the window alone and
 * tell the page nothing of where the reader came from.
 */
export function ExternalLink({
  href,
  children,
  className,
  "aria-label": label,
}: ExternalLinkProps) {
  const open = useOpenWebPage()
  return (
    <a
      href={href}
      onClick={(event) => {
        event.preventDefault()
        open(href)
      }}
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

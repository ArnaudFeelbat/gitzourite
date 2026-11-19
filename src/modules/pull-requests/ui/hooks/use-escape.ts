import { useEffect, useEffectEvent } from "react"

/**
 * Runs `onEscape` on Escape from anywhere in the window, but not from a
 * dialog, whose own Escape closes it, nor once a control used it.
 */
export function useEscape(onEscape: () => void): void {
  const onKeyDown = useEffectEvent((event: KeyboardEvent) => {
    const inDialog =
      event.target instanceof Element &&
      event.target.closest("[role=dialog], [role=alertdialog]") !== null
    if (event.key === "Escape" && !event.defaultPrevented && !inDialog) {
      event.preventDefault()
      onEscape()
    }
  })
  // A document-wide key listener, outside React's tree.
  useEffect(() => {
    const listener = (event: KeyboardEvent) => {
      onKeyDown(event)
    }
    document.addEventListener("keydown", listener)
    return () => {
      document.removeEventListener("keydown", listener)
    }
  }, [])
}

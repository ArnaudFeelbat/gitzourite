import { XIcon } from "lucide-react"
import type { KeyboardEvent } from "react"
import { useTranslation } from "react-i18next"

import { Button } from "@/shared/ui/components/ui/button"
import { Kbd } from "@/shared/ui/components/ui/kbd"
import {
  ResizableHandle,
  ResizablePanel,
} from "@/shared/ui/components/ui/resizable"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/shared/ui/components/ui/tooltip"
import type { ScreenHandle } from "@/shared/ui/module"

// In pixels; the graph takes what the side panels leave.
const DETAIL = { defaultSize: 340, minSize: 240, maxSize: 560 }

// Where Escape belongs to what is typed, not to the panel.
const TEXT_ENTRY = "input, textarea, select, [contenteditable=true]"

/**
 * Whether an Escape pressed in the panel closes it: one no control used
 * already, from the panel itself rather than from a dialog or menu it
 * opened (portalled elsewhere in the page, though React bubbles their keys
 * through the panel), nor from a field being typed in.
 */
function closesPanel(event: KeyboardEvent<HTMLElement>): boolean {
  const { target } = event
  return (
    event.key === "Escape" &&
    !event.defaultPrevented &&
    target instanceof Element &&
    event.currentTarget.contains(target) &&
    target.closest(TEXT_ENTRY) === null
  )
}

/**
 * The detail panel of the screen shown, and the handle that resizes it,
 * while the screen has something selected; nothing otherwise, and the
 * screen takes the room. Rendered inside the shell's panel group, keyed by
 * the screen's route, so each screen's hook runs in a component of its own.
 * Its close button, or Escape inside it, clears the selection.
 */
export function ScreenDetailPanel({
  screen,
}: {
  readonly screen: ScreenHandle
}) {
  const { t } = useTranslation()
  const panel = screen.useDetailPanel()
  if (panel === null) {
    return null
  }
  return (
    <>
      <ResizableHandle />
      <ResizablePanel id="detail" {...DETAIL}>
        <aside
          aria-label={t("shell.detail")}
          // Focusable by a click only: a click on its text, which nothing
          // inside takes, leaves the focus in the panel, so Escape closes it.
          tabIndex={-1}
          className="flex h-full flex-col text-sm outline-none"
          onKeyDown={(event) => {
            if (closesPanel(event)) {
              // The window-wide Escape of a diff shown beside the panel
              // stays out of it.
              event.preventDefault()
              panel.close()
            }
          }}
        >
          <div className="flex shrink-0 justify-end px-1 pt-1">
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={t("shell.closeDetail")}
                    onClick={panel.close}
                  />
                }
              >
                <XIcon />
              </TooltipTrigger>
              <TooltipContent>
                {t("shell.closeDetail")} <Kbd>{t("shell.closeDetailKey")}</Kbd>
              </TooltipContent>
            </Tooltip>
          </div>
          <div className="min-h-0 flex-1">{panel.content}</div>
        </aside>
      </ResizablePanel>
    </>
  )
}

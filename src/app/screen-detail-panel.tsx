import { useTranslation } from "react-i18next"

import {
  ResizableHandle,
  ResizablePanel,
} from "@/shared/ui/components/ui/resizable"
import type { ScreenHandle } from "@/shared/ui/module"

// In pixels; the graph takes what the side panels leave.
const DETAIL = { defaultSize: 340, minSize: 240, maxSize: 560 }

/**
 * The detail panel of the screen shown, and the handle that resizes it,
 * while the screen has something selected; nothing otherwise, and the
 * screen takes the room. Rendered inside the shell's panel group, keyed by
 * the screen's route, so each screen's hook runs in a component of its own.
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
        <aside aria-label={t("shell.detail")} className="h-full text-sm">
          {panel.content}
        </aside>
      </ResizablePanel>
    </>
  )
}

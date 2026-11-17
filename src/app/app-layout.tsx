import { useEffect, useState } from "react"
import { useTranslation } from "react-i18next"
import { Outlet } from "react-router"

import {
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup,
} from "@/shared/ui/components/ui/resizable"

import { AppToolbar } from "./app-toolbar"
import { CommandPalette } from "./command-palette"

// Side panels in pixels, the centre in percent of the window: the graph takes
// what the side panels leave.
const SIDEBAR = { defaultSize: 260, minSize: 180, maxSize: 420 }
const DETAIL = { defaultSize: 340, minSize: 240, maxSize: 560 }
const CENTRE_MIN_SIZE = "30%"

function isPaletteShortcut(event: KeyboardEvent): boolean {
  return (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k"
}

/**
 * GitKraken's layout: the toolbar, then the sidebar, the screen in the centre
 * and the detail panel, resizable against each other.
 */
export function AppLayout() {
  const { t } = useTranslation()
  const [paletteOpen, setPaletteOpen] = useState(false)

  // The shortcut is a document-wide key listener, outside React's tree.
  useEffect(() => {
    const togglePalette = (event: KeyboardEvent) => {
      if (isPaletteShortcut(event)) {
        event.preventDefault()
        setPaletteOpen((open) => !open)
      }
    }
    document.addEventListener("keydown", togglePalette)
    return () => {
      document.removeEventListener("keydown", togglePalette)
    }
  }, [])

  return (
    <div className="flex h-svh flex-col">
      <AppToolbar
        onOpenPalette={() => {
          setPaletteOpen(true)
        }}
      />
      <ResizablePanelGroup orientation="horizontal" className="min-h-0 flex-1">
        <ResizablePanel {...SIDEBAR}>
          <aside
            aria-label={t("shell.sidebar")}
            className="h-full bg-sidebar p-4 text-sm text-sidebar-foreground"
          >
            <p className="text-muted-foreground">{t("shell.sidebarEmpty")}</p>
          </aside>
        </ResizablePanel>
        <ResizableHandle />
        <ResizablePanel minSize={CENTRE_MIN_SIZE}>
          <main className="h-full overflow-auto">
            <Outlet />
          </main>
        </ResizablePanel>
        <ResizableHandle />
        <ResizablePanel {...DETAIL}>
          <aside aria-label={t("shell.detail")} className="h-full p-4 text-sm">
            <p className="text-muted-foreground">{t("shell.detailEmpty")}</p>
          </aside>
        </ResizablePanel>
      </ResizablePanelGroup>
      <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} />
    </div>
  )
}

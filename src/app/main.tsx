import { StrictMode } from "react"
import { createRoot } from "react-dom/client"

import "@/index.css"
import { ThemeProvider } from "@/shared/ui/components/theme-provider"

const rootElement = document.getElementById("root")
if (rootElement === null) {
  throw new Error("index.html has no #root element to mount the app into")
}

createRoot(rootElement).render(
  <StrictMode>
    <ThemeProvider>
      <main>GitZourite</main>
    </ThemeProvider>
  </StrictMode>
)

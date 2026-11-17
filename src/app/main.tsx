import { StrictMode } from "react"
import { createRoot } from "react-dom/client"

const rootElement = document.getElementById("root")
if (rootElement === null) {
  throw new Error("index.html has no #root element to mount the app into")
}

createRoot(rootElement).render(
  <StrictMode>
    <main>GitZourite</main>
  </StrictMode>
)

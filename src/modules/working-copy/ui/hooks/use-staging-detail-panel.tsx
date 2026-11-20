import type { DetailPanel } from "@/shared/ui/module"

import { StagingPanel } from "../components/staging-panel"

/**
 * The detail panel while a working-copy file's diff shows: the staging
 * area it was opened from.
 */
export function useStagingDetailPanel(): DetailPanel {
  return { content: <StagingPanel /> }
}

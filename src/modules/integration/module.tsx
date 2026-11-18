import type { GitZouriteModule } from "@/shared/ui/module"

import { ConflictsBanner } from "./ui/components/conflicts-banner"
import { ConflictsSection } from "./ui/components/conflicts-section"
import { IntegrationProvider } from "./ui/components/integration-provider"
import { useIntegrationRefresh } from "./ui/hooks/use-integration"
import { useIntegrationBranchMenuActions } from "./ui/hooks/use-integration-branch-menu-actions"
import { useIntegrationCommitMenuActions } from "./ui/hooks/use-integration-commit-menu-actions"
import { useIntegrationPalette } from "./ui/hooks/use-integration-palette"

export const integrationModule: GitZouriteModule = {
  // Its views live in the shell and in the other modules' slots.
  routes: [],
  Provider: IntegrationProvider,
  usePaletteSection: useIntegrationPalette,
  useRefresh: useIntegrationRefresh,
  useBranchMenuActions: useIntegrationBranchMenuActions,
  useCommitMenuActions: useIntegrationCommitMenuActions,
  WorkInProgressSection: ConflictsSection,
  Banner: ConflictsBanner,
}

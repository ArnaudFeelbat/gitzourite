import type { GitZouriteModule } from "@/shared/ui/module"

import { BranchesProvider } from "./ui/components/branches-provider"
import { BranchesSection } from "./ui/components/branches-section"
import { useBranchesRefresh } from "./ui/hooks/use-branches"
import { useBranchesCommitMenuActions } from "./ui/hooks/use-branches-commit-menu-actions"
import { useBranchesPalette } from "./ui/hooks/use-branches-palette"

export const branchesModule: GitZouriteModule = {
  // Its views live in the shell: the sidebar, the toolbar and the palette.
  routes: [],
  Provider: BranchesProvider,
  usePaletteSection: useBranchesPalette,
  useRefresh: useBranchesRefresh,
  SidebarSection: BranchesSection,
  useCommitMenuActions: useBranchesCommitMenuActions,
}

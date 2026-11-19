import type { GitZouriteModule } from "@/shared/ui/module"

import { RepositoryDialogs } from "./ui/components/repository-dialogs"
import { useRepositoryPalette } from "./ui/hooks/use-repository-palette"
import { useRepositoryRefresh } from "./ui/hooks/use-repository"
import { useWorktreeCommitMenuActions } from "./ui/hooks/use-worktree-commit-menu-actions"

export const repositoriesModule: GitZouriteModule = {
  // Its screen states wrap the screen of the module showing a repository
  // (WorkspacePage), so it routes nothing of its own.
  routes: [],
  Provider: RepositoryDialogs,
  usePaletteSection: useRepositoryPalette,
  useRefresh: useRepositoryRefresh,
  useCommitMenuActions: useWorktreeCommitMenuActions,
}

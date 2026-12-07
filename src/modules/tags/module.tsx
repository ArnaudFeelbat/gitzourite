import type { GitZouriteModule } from "@/shared/ui/module"

import { TagsProvider } from "./ui/components/tags-provider"
import { TagsSection } from "./ui/components/tags-section"
import { useTagsRefresh } from "./ui/hooks/use-tags"
import { useTagsCommitMenuActions } from "./ui/hooks/use-tags-commit-menu-actions"

export const tagsModule: GitZouriteModule = {
  // Its views live in the shell: the sidebar and the graph's menu.
  routes: [],
  Provider: TagsProvider,
  useRefresh: useTagsRefresh,
  SidebarSection: TagsSection,
  useCommitMenuActions: useTagsCommitMenuActions,
}

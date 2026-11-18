import { GITZOURITE_MODULES } from "./modules"

/**
 * Every module's Refresh, as one: the registry is a fixed list, so each
 * module's hook runs on every render in the same order, as the rules of
 * hooks require.
 */
export function useModuleRefresh(): () => Promise<void> {
  const refreshes = GITZOURITE_MODULES.flatMap((module) =>
    module.useRefresh === undefined ? [] : [module.useRefresh()]
  )
  return async () => {
    await Promise.all(refreshes.map((refresh) => refresh()))
  }
}

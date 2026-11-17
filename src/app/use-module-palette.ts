import type { PaletteSection } from "@/shared/ui/module"

import { GITZOURITE_MODULES } from "./modules"

/**
 * Every module's palette entries. The registry is a fixed list, so each
 * module's hook runs on every render in the same order, as the rules of
 * hooks require.
 */
export function useModulePalette(): readonly PaletteSection[] {
  return GITZOURITE_MODULES.flatMap((module) =>
    module.usePaletteSection === undefined ? [] : [module.usePaletteSection()]
  )
}

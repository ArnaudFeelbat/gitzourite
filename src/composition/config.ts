import { z } from "zod"

import { assertNever } from "@/shared/domain"
import { isInsideTauri } from "@/shared/infrastructure/tauri-runtime"

// One entry per transport an adapter serves: the Rust side through `invoke`,
// and the deterministic in-memory adapters.
const DATA_SOURCES = ["tauri", "mock"] as const

export type DataSource = (typeof DATA_SOURCES)[number]

export interface AppConfig {
  readonly dataSource: DataSource
}

// `VITE_…=` on a blank .env line means "not set", not an empty choice.
function unsetWhenBlank<Schema extends z.ZodType>(schema: Schema) {
  return z.preprocess(
    (value) =>
      typeof value === "string" && value.trim() === "" ? undefined : value,
    schema
  )
}

const environmentSchema = z.object({
  VITE_DATA_SOURCE: unsetWhenBlank(z.enum(DATA_SOURCES).optional()),
})

/**
 * Vite inlines VITE_* at build time, so a wrong value must stop the app here
 * rather than surface later as an empty screen. Outside the Tauri window
 * there is no Rust side to call, so the data source falls back to the mocks
 * unless `tauri` was asked for explicitly.
 */
export function parseConfig(
  environment: Readonly<Record<string, unknown>>,
  insideTauri: boolean
): AppConfig {
  const outcome = environmentSchema.safeParse(environment)
  if (!outcome.success) {
    throw new Error(
      `Invalid GitZourite environment:\n${z.prettifyError(outcome.error)}`
    )
  }
  const requested = outcome.data.VITE_DATA_SOURCE
  switch (requested) {
    case undefined:
      return { dataSource: insideTauri ? "tauri" : "mock" }
    case "mock":
      return { dataSource: "mock" }
    case "tauri":
      if (!insideTauri) {
        throw new Error(
          "VITE_DATA_SOURCE=tauri needs the Tauri window: run `pnpm tauri dev`"
        )
      }
      return { dataSource: "tauri" }
    default:
      return assertNever(requested)
  }
}

export const appConfig: AppConfig = parseConfig(
  import.meta.env,
  isInsideTauri()
)

import type { InvokeArgs } from "@tauri-apps/api/core"
import type { z } from "zod"

import { GatewayError } from "@/shared/application"
import {
  gatewayErrorOf,
  invokeCommand,
} from "@/shared/infrastructure/tauri-invoke"

import { MalformedAnswer } from "./mapper"

/**
 * Calls a history command and maps its answer to the domain. The history
 * expects no failure as a value: every failure, `not-found` included, is a
 * GatewayError, and an answer the mapper refuses is `invalid-response`.
 */
export async function askRust<Schema extends z.ZodType, Value>(
  command: string,
  args: InvokeArgs,
  schema: Schema,
  toDomain: (dto: z.output<Schema>) => Value
): Promise<Value> {
  const outcome = await invokeCommand(command, args, schema)
  if (!outcome.ok) {
    throw gatewayErrorOf(outcome.error)
  }
  try {
    return toDomain(outcome.value)
  } catch (cause: unknown) {
    if (cause instanceof MalformedAnswer) {
      throw new GatewayError("invalid-response", { cause })
    }
    throw cause
  }
}

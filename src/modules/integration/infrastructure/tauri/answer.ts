import type { InvokeArgs } from "@tauri-apps/api/core"
import type { z } from "zod"

import { GatewayError } from "@/shared/application"
import {
  gatewayErrorOf,
  invokeCommand,
  type CommandFailure,
  type CommandFailureKind,
} from "@/shared/infrastructure/tauri-invoke"

import { MalformedAnswer } from "./mapper"

/**
 * Maps an answer to the domain; one the mapper refuses is the GatewayError
 * `invalid-response`, as one that does not parse.
 */
export function toDomain<Dto, Value>(
  dto: Dto,
  map: (dto: Dto) => Value
): Value {
  try {
    return map(dto)
  } catch (cause: unknown) {
    if (cause instanceof MalformedAnswer) {
      throw new GatewayError("invalid-response", { cause })
    }
    throw cause
  }
}

/**
 * Runs a command whose every failure is a GatewayError: no outcome of it is
 * an expected refusal.
 */
export async function askRust<Schema extends z.ZodType, Value>(
  command: string,
  args: InvokeArgs,
  schema: Schema,
  map: (dto: z.output<Schema>) => Value
): Promise<Value> {
  const outcome = await invokeCommand(command, args, schema)
  if (!outcome.ok) {
    throw gatewayErrorOf(outcome.error)
  }
  return toDomain(outcome.value, map)
}

/** A command's failure that the operation expects, with git's words. */
interface Refusal<Kind extends CommandFailureKind> {
  readonly kind: Kind
  readonly details: string | null
}

/**
 * The failure as one of the refusals `expected` lists, an outcome of the
 * operation; any other is a GatewayError.
 */
export function refusalOf<Kind extends CommandFailureKind>(
  failure: CommandFailure,
  expected: readonly Kind[]
): Refusal<Kind> {
  const kind = expected.find((candidate) => candidate === failure.kind)
  if (kind === undefined) {
    throw gatewayErrorOf(failure)
  }
  return { kind, details: failure.details }
}

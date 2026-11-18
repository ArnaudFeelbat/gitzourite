import { GatewayError } from "@/shared/application"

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

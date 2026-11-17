/**
 * An expected outcome: a value, or the reason it could not be had, as a
 * discriminated union. Exceptions are for bugs and for GatewayError
 * (CLAUDE.md, Errors).
 */
export type Result<Value, Failure> =
  | { readonly ok: true; readonly value: Value }
  | { readonly ok: false; readonly error: Failure }

export function succeed<Value>(value: Value): Result<Value, never> {
  return { ok: true, value }
}

export function fail<Failure>(error: Failure): Result<never, Failure> {
  return { ok: false, error }
}

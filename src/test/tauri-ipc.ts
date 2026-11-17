/**
 * Fails a mocked command as Tauri does: with what the command serialized,
 * or Tauri's own plain string, never an Error.
 */
export function tauriRejection(payload: unknown): never {
  throw payload
}

/** A command's argument, as Rust would deserialize it from `args`. */
export function commandArgument(args: unknown, name: string): unknown {
  return typeof args === "object" && args !== null
    ? Object.entries(args).find(([key]) => key === name)?.[1]
    : undefined
}

/**
 * Closes a switch on a union: a new variant becomes a compile error at every
 * switch that must handle it, and an unparsed one a loud failure at run time.
 */
export function assertNever(value: never): never {
  throw new Error(`Unhandled variant: ${JSON.stringify(value)}`)
}

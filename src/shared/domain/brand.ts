declare const brandTag: unique symbol

/**
 * A primitive only a parser can produce, so a value of one kind never
 * compiles where another kind is expected: a `RepositoryPath` is not any
 * string.
 */
export type Brand<Value, Name extends string> = Value & {
  readonly [brandTag]: Name
}

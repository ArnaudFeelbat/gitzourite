export const SUPPORTED_LANGUAGES = ["fr", "en"] as const

export type Language = (typeof SUPPORTED_LANGUAGES)[number]

/** The app opens in French whatever the system's language. */
export const DEFAULT_LANGUAGE: Language = "fr"

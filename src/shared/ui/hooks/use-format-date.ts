import { useTranslation } from "react-i18next"

/**
 * Dates in the reader's language and time zone (CLAUDE.md, Text): the
 * formatter follows the language the app shows; the time zone is the
 * system's, which Intl uses by default.
 */
export function useFormatDate(): (date: Date) => string {
  const { i18n } = useTranslation()
  const format = new Intl.DateTimeFormat(i18n.language, {
    dateStyle: "medium",
    timeStyle: "short",
  })
  return (date) => format.format(date)
}

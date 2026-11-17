import i18n from "i18next"
import { describe, expect, it } from "vitest"

import { SUPPORTED_LANGUAGES } from "@/shared/ui/i18n/languages"

import "./i18n"

/** Every leaf key of a bundle, as dotted paths. */
function keyPaths(node: unknown, prefix = ""): string[] {
  if (typeof node === "object" && node !== null) {
    return Object.entries(node).flatMap(([key, child]) =>
      keyPaths(child, prefix === "" ? key : `${prefix}.${key}`)
    )
  }
  return [prefix]
}

/** Every leaf text of a bundle; a leaf that is not a string counts as "". */
function leafTexts(node: unknown): string[] {
  if (typeof node === "object" && node !== null) {
    return Object.values(node).flatMap(leafTexts)
  }
  return [typeof node === "string" ? node : ""]
}

function namespaces(): string[] {
  return [i18n.options.ns ?? []].flat()
}

describe("i18n", () => {
  it("opens in French and labels the page so", () => {
    expect(i18n.language).toBe("fr")
    expect(document.documentElement.lang).toBe("fr")
  })

  it("relabels the page with the language it switches to", async () => {
    await i18n.changeLanguage("en")

    expect(document.documentElement.lang).toBe("en")
  })

  // The type check catches a missing key at build time; this catches it in
  // the bundles as they load, both ways, and names the key.
  it.each(SUPPORTED_LANGUAGES)(
    "gives %s exactly the keys French has, in every namespace",
    (language) => {
      for (const namespace of namespaces()) {
        const french = keyPaths(i18n.getResourceBundle("fr", namespace))
        const other = keyPaths(i18n.getResourceBundle(language, namespace))

        expect(other.sort()).toEqual(french.sort())
      }
    }
  )

  it("leaves no text empty", () => {
    for (const language of SUPPORTED_LANGUAGES) {
      for (const namespace of namespaces()) {
        expect(
          leafTexts(i18n.getResourceBundle(language, namespace))
        ).not.toContain("")
      }
    }
  })
})

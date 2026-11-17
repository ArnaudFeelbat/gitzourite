import i18n from "i18next"
import { describe, expect, it } from "vitest"

import { GATEWAY_ERROR_KINDS } from "@/shared/application"

import { gatewayErrorTextKey } from "./gateway-error-text"

describe("gatewayErrorTextKey", () => {
  it.each(GATEWAY_ERROR_KINDS)(
    "gives %s a sentence of its own, in French and English",
    (kind) => {
      const key = gatewayErrorTextKey(kind)

      expect(i18n.exists(key, { lng: "fr" })).toBe(true)
      expect(i18n.exists(key, { lng: "en" })).toBe(true)
    }
  )

  it("never gives two kinds the same sentence", () => {
    const keys = new Set(GATEWAY_ERROR_KINDS.map(gatewayErrorTextKey))

    expect(keys.size).toBe(GATEWAY_ERROR_KINDS.length)
  })
})

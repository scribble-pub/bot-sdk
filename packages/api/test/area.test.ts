import { describe, expect, it } from "vitest"
import {
    AREA_GRID_SIZE,
    AREAS,
    areasOverlap,
    areaToBounds,
    MAX_AREA_CLAIM_TTL_SECONDS,
    MAX_AREA_PREFERENCES,
    parseClaimAreaPayload,
} from "../src/index.mjs"

describe("area helpers", () => {
    it("detects overlap accurately including center vs 6x6 and 3x3 corners", () => {
        expect(areasOverlap(AREAS.TOP_LEFT, AREAS.TOP_RIGHT)).toBe(false)
        expect(areasOverlap(AREAS.TOP_LEFT, AREAS.BOTTOM_LEFT)).toBe(false)
        expect(areasOverlap(AREAS.TOP_LEFT, AREAS.CENTER)).toBe(true)
        expect(areasOverlap({ x: 0, y: 0, w: 3, h: 3 }, AREAS.CENTER)).toBe(false)
        expect(areasOverlap(AREAS.FULL, AREAS.BOTTOM_RIGHT)).toBe(true)
    })

    it("converts 12x12 grid areas to canvas pixel bounds", () => {
        expect(areaToBounds(AREAS.FULL)).toEqual({ x: 0, y: 0, width: 1000, height: 700 })
        expect(areaToBounds(AREAS.CENTER)).toEqual({ x: 250, y: 175, width: 500, height: 350 })
        expect(areaToBounds(AREAS.TOP_RIGHT, 1200, 600)).toEqual({
            x: 600,
            y: 0,
            width: 600,
            height: 300,
        })
        expect(areaToBounds({ x: 4, y: 0, w: 4, h: 12 }, 1200, 600)).toEqual({
            x: 400,
            y: 0,
            width: 400,
            height: 600,
        })
    })
})

describe("parseClaimAreaPayload", () => {
    it("accepts valid payloads", () => {
        const res = parseClaimAreaPayload({
            areas: [AREAS.TOP_LEFT, AREAS.TOP_RIGHT],
            session: 1764590000,
            ttlSeconds: 600,
        })
        expect(res.success).toBe(true)
    })

    it("rejects empty, out-of-bounds, and out-of-range payloads", () => {
        expect(parseClaimAreaPayload({ areas: [] }).success).toBe(false)
        expect(parseClaimAreaPayload({ areas: [{ x: 7, y: 0, w: 6, h: 6 }] }).success).toBe(false)
        expect(
            parseClaimAreaPayload({ areas: [{ x: 0, y: AREA_GRID_SIZE, w: 1, h: 1 }] }).success,
        ).toBe(false)
        expect(parseClaimAreaPayload({ areas: [{ x: 0, y: 0, w: 0, h: 6 }] }).success).toBe(false)
        expect(
            parseClaimAreaPayload({
                areas: Array.from({ length: MAX_AREA_PREFERENCES + 1 }, () => AREAS.TOP_LEFT),
            }).success,
        ).toBe(false)
        expect(
            parseClaimAreaPayload({
                areas: [AREAS.TOP_LEFT],
                ttlSeconds: MAX_AREA_CLAIM_TTL_SECONDS + 1,
            }).success,
        ).toBe(false)
    })
})

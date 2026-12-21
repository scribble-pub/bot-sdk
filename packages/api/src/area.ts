import { AREA_GRID_SIZE, type Area } from "./schemas.js"

/**
 * Common placements on the 12×12 canvas area grid.
 *
 * A 12×12 grid divides evenly by 2, 3, and 4, so halves, thirds, quarters, half-size corners, and a
 * half-size center all align on exact grid lines.
 */
export const AREAS = {
    FULL: { x: 0, y: 0, w: 12, h: 12 },
    CENTER: { x: 3, y: 3, w: 6, h: 6 },
    TOP_LEFT: { x: 0, y: 0, w: 6, h: 6 },
    TOP_RIGHT: { x: 6, y: 0, w: 6, h: 6 },
    BOTTOM_LEFT: { x: 0, y: 6, w: 6, h: 6 },
    BOTTOM_RIGHT: { x: 6, y: 6, w: 6, h: 6 },
    TOP_HALF: { x: 0, y: 0, w: 12, h: 6 },
    BOTTOM_HALF: { x: 0, y: 6, w: 12, h: 6 },
    LEFT_HALF: { x: 0, y: 0, w: 6, h: 12 },
    RIGHT_HALF: { x: 6, y: 0, w: 6, h: 12 },
} as const satisfies Record<string, Area>

/**
 * Canvas pixel bounds corresponding to an {@link Area}.
 */
export type AreaBounds = {
    x: number
    y: number
    width: number
    height: number
}

/**
 * Returns `true` if two areas on the 12×12 grid intersect. Touching edges do not count as overlap.
 */
export function areasOverlap(a: Area, b: Area): boolean {
    return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
}

/**
 * Converts a logical 12×12 grid {@link Area} into canvas coordinates.
 * Defaults to the standard 1000×700 canvas dimensions; pass `sessionMeta.canvasWidth` and
 * `sessionMeta.canvasHeight` if you read them from the room state.
 */
export function areaToBounds(area: Area, canvasWidth = 1000, canvasHeight = 700): AreaBounds {
    return {
        x: (area.x / AREA_GRID_SIZE) * canvasWidth,
        y: (area.y / AREA_GRID_SIZE) * canvasHeight,
        width: (area.w / AREA_GRID_SIZE) * canvasWidth,
        height: (area.h / AREA_GRID_SIZE) * canvasHeight,
    }
}

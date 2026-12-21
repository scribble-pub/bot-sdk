import { describe, expect, it } from "vitest"
import { parseHookRequest, parseHookResponse } from "../src/index.mjs"

describe("grants", () => {
    it("keeps the grants of buttons and takes the grant actions", () => {
        const parsed = parseHookResponse([
            { type: "sp.setView", grants: ["g"], layerLocalId: 1 },
            { type: "sp.checkSession", session: 1 },
            {
                type: "sp.setMenu",
                buttons: [{ id: "join", label: "Join", grants: ["view", "chat"] }],
            },
            { type: "bot.releaseGrants", all: true },
        ])
        expect(parsed.success).toBe(true)
        expect(parsed.success && parsed.data.actions?.[2]).toMatchObject({
            buttons: [{ grants: ["view", "chat"] }],
        })
    })

    it("refuses releasing both or neither, and unknown grants", () => {
        for (const action of [
            { type: "bot.releaseGrants" },
            { type: "bot.releaseGrants", all: true, grants: ["g"] },
            {
                type: "chat.setButtons",
                localId: 1,
                buttons: [{ id: "a", label: "A", grants: ["camera"] }],
            },
        ]) {
            expect(parseHookResponse([action]).success).toBe(false)
        }
    })

    it("takes chat.playerMessages", () => {
        const trigger = {
            type: "chat.playerMessages",
            room: "r",
            timestamp: 1,
            directUrl: "https://x",
            spSession: 1,
            triggerId: "t",
            attempt: 1,
            messages: [
                {
                    messageId: 1,
                    timestamp: 1,
                    arrivedAt: 1000,
                    text: "cat",
                    username: "a",
                    userId: "u",
                    recipientKey: "k",
                },
            ],
        }
        expect(parseHookRequest({ trigger }).success).toBe(true)
        expect(parseHookRequest({ trigger: { ...trigger, messages: [{}] } }).success).toBe(false)
    })
})

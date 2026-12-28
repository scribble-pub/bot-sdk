import { describe, expect, it } from "vitest"
import { parseHookRequest, parseHookResponse } from "../src/index.mjs"

describe("grants", () => {
    it("keeps the grants of buttons and takes the grant actions", () => {
        const parsed = parseHookResponse([
            { type: "sp.setView", grants: ["g"], layerLocalId: 1 },
            { type: "sp.notifyActivity", grants: ["g"], layerLocalId: 7 },
            { type: "sp.checkSession", session: 1 },
            {
                type: "sp.setMenu",
                buttons: [{ id: "join", label: "Join", grants: ["view", "chat", "activity"] }],
            },
            { type: "bot.releaseGrants", all: true },
            { type: "sp.notifyActivity", grants: ["g"], layerLocalId: 7 },
        ])
        expect(parsed.success).toBe(true)
        expect(parsed.success && parsed.data.actions?.[3]).toMatchObject({
            buttons: [{ grants: ["view", "chat", "activity"] }],
        })
    })

    it("refuses releasing both or neither, and unknown grants", () => {
        for (const action of [
            { type: "bot.releaseGrants" },
            { type: "sp.notifyActivity", grants: [], layerLocalId: 7 },
            { type: "sp.notifyActivity", grants: ["g"] },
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

    it("takes sp.layerActivity", () => {
        const trigger = {
            type: "sp.layerActivity",
            room: "r",
            timestamp: 1,
            directUrl: "https://x",
            spSession: 1,
            permissions: ["room.read", "sp.draw", "sp.see"],
            triggerId: "t",
            attempt: 1,
            layerLocalId: 7,
            grantId: "g",
            userId: "u",
        }
        expect(parseHookRequest({ trigger }).success).toBe(true)
        expect(parseHookRequest({ trigger: { ...trigger, grantId: 1 } }).success).toBe(false)
    })

    it("takes chat.playerMessages", () => {
        const trigger = {
            type: "chat.playerMessages",
            room: "r",
            timestamp: 1,
            directUrl: "https://x",
            spSession: 1,
            permissions: ["chat.write", "room.read", "sp.see"],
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

    it("takes room.added and room.removed", () => {
        const added = {
            type: "room.added",
            room: "r",
            timestamp: 1,
            directUrl: "https://x",
            spSession: 1,
            permissions: ["chat.write", "room.read", "sp.see"],
            triggerId: "t",
            attempt: 1,
        }
        expect(parseHookRequest({ trigger: added }).success).toBe(true)
        expect(parseHookRequest({ trigger: { ...added, permissions: "room.read" } }).success).toBe(
            false,
        )

        const removed = {
            type: "room.removed",
            room: "r",
            timestamp: 1,
            directUrl: "https://x",
            permissions: [],
            triggerId: "t",
            attempt: 1,
        }
        expect(parseHookRequest({ trigger: removed }).success).toBe(true)
        expect(parseHookRequest({ trigger: { ...removed, permissions: undefined } }).success).toBe(
            false,
        )
    })
})

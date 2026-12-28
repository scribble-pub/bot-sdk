import { createServer } from "node:http"
import type { AddressInfo } from "node:net"
import { Hono } from "hono"
import { afterEach, describe, expect, it, vi } from "vitest"
import type {
    Action,
    ChatAddressedTrigger,
    HookResponse,
    ScratchpadObjectPayload,
    ShowTo,
} from "../src/index.mjs"
import ScribblePubBot, {
    AREAS,
    BACKGROUND_FRAME_ID,
    FOREGROUND_LAYER_ID,
    MAX_ACTIONS,
    MAX_CHAT_BUTTONS,
    MAX_CHAT_COMMANDS,
    MAX_LOCAL_ID,
    ScribblePubApiError,
    ScribblePubValidationError,
    type ValidationError,
} from "../src/index.mjs"

const TOKEN = "test-secret-token"
const AP = "https://ap.scribble.pub"

type AddressedPayload = { trigger: ChatAddressedTrigger }

/** A message replying to one of the bot's own messages, which the bot recognizes by `localId`. */
function replyPayload(overrides: Partial<ChatAddressedTrigger> = {}): AddressedPayload {
    return hookPayload({
        text: "and what about this?",
        replyToMessageId: 77,
        replyTo: {
            messageId: 77,
            localId: 77,
            username: "TestBot",
            userId: "bXq4Lm8RdT",
            text: "Hi there!",
        },
        ...overrides,
    })
}

function hookPayload(overrides: Partial<ChatAddressedTrigger> = {}): AddressedPayload {
    return {
        trigger: {
            type: "chat.addressed",
            text: "@TestBot hello",
            room: "main",
            timestamp: 1779999999999,
            username: "TheBestArtist",
            userId: "uK3n9Qw2zL",
            recipientKey: "uK3n9Qw2zL.tb8c1a.Zk3Lq0Xw9RtP2mVb7Ht2Nc",
            messageId: 4210,
            directUrl: "https://eu.scribble.pub",
            spSession: 1764590000,
            permissions: ["chat.write", "room.read", "sp.see"],
            triggerId: "t9f3Kq0Lz2mA",
            attempt: 1,
            ...overrides,
        },
    }
}

async function sign(token: string, payload: string): Promise<string> {
    const key = await crypto.subtle.importKey(
        "raw",
        new TextEncoder().encode(token),
        { name: "HMAC", hash: "SHA-256" },
        false,
        ["sign"],
    )
    const sigBuffer = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(payload))
    const sigHex = Array.from(new Uint8Array(sigBuffer))
        .map((b) => b.toString(16).padStart(2, "0"))
        .join("")
    return `sha256=${sigHex}`
}

function appWithBot(bot: ScribblePubBot) {
    const app = new Hono()
    app.post("/webhook", (c) => bot.handleHook(c.req.raw))
    return app
}

/** Signs `payload` and posts it to a bot's webhook, the way the platform does. */
async function postHook(bot: ScribblePubBot, payload: string) {
    return appWithBot(bot).request("/webhook", {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            "X-Scribble-Pub-Signature": await sign(TOKEN, payload),
        },
        body: payload,
    })
}

describe("scribble.pub bot with Hono", () => {
    it("handles webhook correctly with Hono", async () => {
        const bot = new ScribblePubBot({ token: TOKEN })

        bot.on("hook", (trigger) => {
            return [
                {
                    type: "chat.putMessage",
                    text: `Responding to a ${trigger.type} in ${trigger.room}`,
                },
            ]
        })

        const res = await postHook(bot, JSON.stringify(hookPayload()))

        expect(res.status).toBe(200)

        const data = await res.json()
        expect(data).toEqual({
            actions: [
                {
                    type: "chat.putMessage",
                    text: "Responding to a chat.addressed in main",
                },
            ],
        } as HookResponse)
    })

    it("acknowledges with an empty list when the handler returns nothing", async () => {
        const bot = new ScribblePubBot({ token: TOKEN })

        bot.on("hook", () => undefined)

        const res = await postHook(bot, JSON.stringify(hookPayload()))

        expect(res.status).toBe(200)
        expect(await res.json()).toEqual({ actions: [] } as HookResponse)
    })

    it("awaits an async handler before answering", async () => {
        const bot = new ScribblePubBot({ token: TOKEN })

        bot.on("chat.addressed", async (trigger) => {
            await new Promise((resolve) => setTimeout(resolve, 5))
            return [{ type: "chat.putMessage", text: `Hi, ${trigger.username}!` }]
        })

        const res = await postHook(bot, JSON.stringify(hookPayload()))

        expect(res.status).toBe(200)
        expect(await res.json()).toEqual({
            actions: [{ type: "chat.putMessage", text: "Hi, TheBestArtist!" }],
        } as HookResponse)
    })

    it("rejects invalid signature", async () => {
        const bot = new ScribblePubBot({ token: TOKEN })

        const res = await appWithBot(bot).request("/webhook", {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "X-Scribble-Pub-Signature": "sha256=invalid-signature-here",
            },
            body: JSON.stringify({ event: "message" }),
        })

        expect(res.status).toBe(401)
    })

    it("rejects malformed JSON", async () => {
        const bot = new ScribblePubBot({ token: TOKEN })
        bot.on("hook", () => [])

        const res = await postHook(bot, "{not valid json")

        expect(res.status).toBe(400)
    })

    it("rejects a payload that doesn't match the HookRequest schema", async () => {
        const bot = new ScribblePubBot({ token: TOKEN })
        bot.on("hook", () => [])

        const res = await postHook(bot, JSON.stringify({ event: "message" }))

        expect(res.status).toBe(400)

        const data = await res.json()
        expect(data.error).toBe("invalid payload")
        expect(data.details).toEqual(
            expect.arrayContaining([expect.objectContaining({ path: "trigger" })]),
        )
    })

    it("rejects the legacy `trigger` spelling of the discriminant", async () => {
        const bot = new ScribblePubBot({ token: TOKEN })
        bot.on("hook", () => [])

        const { type, ...rest } = hookPayload().trigger
        const res = await postHook(bot, JSON.stringify({ trigger: { ...rest, trigger: type } }))

        expect(res.status).toBe(400)
        expect((await res.json()).details).toEqual(
            expect.arrayContaining([expect.objectContaining({ path: "trigger.type" })]),
        )
    })

    it('offers an unsupported trigger to the "unsupported" handler, base fields and all', async () => {
        const bot = new ScribblePubBot({ token: TOKEN })
        const seen = vi.fn()

        bot.on("chat.addressed", () => [{ type: "chat.putMessage", text: "should not run" }])
        bot.on("unsupported", (trigger) => {
            seen(trigger.type, trigger.room)
            return [{ type: "chat.putMessage", text: `dropped ${trigger.type}` }]
        })

        const { room, timestamp, directUrl } = hookPayload().trigger
        const payload = JSON.stringify({
            trigger: { type: "chat.somethingNew", room, timestamp, directUrl },
        })

        const res = await postHook(bot, payload)

        expect(res.status).toBe(200)
        expect(seen).toHaveBeenCalledWith("chat.somethingNew", "main")
        // Its actions are applied like any other handler's.
        expect(await res.json()).toEqual({
            actions: [{ type: "chat.putMessage", text: "dropped chat.somethingNew" }],
        } as HookResponse)
    })

    it("delivers a reply to the bot's own message, identifiable by localId", async () => {
        const bot = new ScribblePubBot({ token: TOKEN })

        bot.on("chat.addressed", (trigger) => [
            {
                type: "chat.putMessage",
                text: `${trigger.username} replied to my #${trigger.replyTo?.localId}`,
                localId: trigger.messageId,
                replyTo: { messageId: trigger.messageId },
            },
        ])

        const res = await postHook(bot, JSON.stringify(replyPayload()))

        expect(res.status).toBe(200)
        expect(await res.json()).toEqual({
            actions: [
                {
                    type: "chat.putMessage",
                    text: "TheBestArtist replied to my #77",
                    localId: 4210,
                    replyTo: { messageId: 4210 },
                },
            ],
        } as HookResponse)
    })

    it("delivers a reply to another user's message, quote and all", async () => {
        const bot = new ScribblePubBot({ token: TOKEN })
        const seen = vi.fn()

        bot.on("chat.addressed", (trigger) => {
            // No localId: the reply targets somebody else's message, not the bot's.
            seen(trigger.replyTo?.username, trigger.replyTo?.localId, trigger.replyTo?.quoteText)
            return []
        })

        const payload = hookPayload({
            text: "@TestBot what do you think?",
            replyToMessageId: 4100,
            replyTo: {
                messageId: 4100,
                username: "Mary",
                userId: "uVb7Ht2ZpN",
                text: "👽👾🤖 Danger! The reactor is melting! Danger!",
                quoteStart: 16,
                quoteText: "reactor",
            },
        })

        const res = await postHook(bot, JSON.stringify(payload))

        expect(res.status).toBe(200)
        expect(seen).toHaveBeenCalledWith("Mary", undefined, "reactor")
    })

    it("delivers a plain tag with no replyTo at all", async () => {
        const bot = new ScribblePubBot({ token: TOKEN })
        const seen = vi.fn()

        bot.on("chat.addressed", (trigger) => {
            seen(trigger.replyTo)
            return []
        })

        const res = await postHook(bot, JSON.stringify(hookPayload()))

        expect(res.status).toBe(200)
        expect(seen).toHaveBeenCalledWith(undefined)
    })

    it("delivers the author's userId, on the trigger and on replyTo alike", async () => {
        const bot = new ScribblePubBot({ token: TOKEN })
        const seen = vi.fn()

        bot.on("chat.addressed", (trigger) => {
            seen(trigger.userId, trigger.replyTo?.userId)
            return []
        })

        const payload = hookPayload({
            userId: "g7Ht2Vb0mR",
            replyToMessageId: 4100,
            replyTo: { messageId: 4100, username: "Mary", userId: "uVb7Ht2ZpN", text: "hi" },
        })

        const res = await postHook(bot, JSON.stringify(payload))

        expect(res.status).toBe(200)
        expect(seen).toHaveBeenCalledWith("g7Ht2Vb0mR", "uVb7Ht2ZpN")
    })

    it("delivers privileged, absent when the user isn't", async () => {
        const bot = new ScribblePubBot({ token: TOKEN })
        const seen = vi.fn()

        bot.on("chat.addressed", (trigger) => {
            seen(trigger.privileged)
            return []
        })

        expect(
            (await postHook(bot, JSON.stringify(hookPayload({ privileged: true })))).status,
        ).toBe(200)
        expect((await postHook(bot, JSON.stringify(hookPayload()))).status).toBe(200)
        expect(seen.mock.calls).toEqual([[true], [undefined]])
    })

    it("rejects a privileged that isn't a boolean", async () => {
        const bot = new ScribblePubBot({ token: TOKEN })
        bot.on("hook", () => [])

        const res = await postHook(
            bot,
            JSON.stringify({ trigger: { ...hookPayload().trigger, privileged: "yes" } }),
        )

        expect(res.status).toBe(400)
        expect((await res.json()).details).toEqual(
            expect.arrayContaining([expect.objectContaining({ path: "trigger.privileged" })]),
        )
    })

    it("rejects a chat trigger without a userId", async () => {
        const bot = new ScribblePubBot({ token: TOKEN })
        bot.on("hook", () => [])

        const { userId, ...trigger } = hookPayload().trigger
        const res = await postHook(bot, JSON.stringify({ trigger }))

        expect(res.status).toBe(400)
        expect((await res.json()).details).toEqual(
            expect.arrayContaining([expect.objectContaining({ path: "trigger.userId" })]),
        )
    })

    it("delivers a reply whose target is gone as an id with no replyTo", async () => {
        const bot = new ScribblePubBot({ token: TOKEN })
        const seen = vi.fn()

        bot.on("chat.addressed", (trigger) => {
            seen(trigger.replyToMessageId, trigger.replyTo)
            return []
        })

        // Deleted, hidden, and expired parents look alike: the id survives, nothing else does.
        const { replyTo, ...trigger } = replyPayload().trigger
        const res = await postHook(bot, JSON.stringify({ trigger }))

        expect(res.status).toBe(200)
        expect(seen).toHaveBeenCalledWith(77, undefined)
    })

    it("rejects a replyTo missing a field a live parent always has", async () => {
        const bot = new ScribblePubBot({ token: TOKEN })
        bot.on("hook", () => [])

        const { text, ...replyTo } = replyPayload().trigger.replyTo as Record<string, unknown>
        const payload = replyPayload({ replyTo } as Partial<ChatAddressedTrigger>)
        const res = await postHook(bot, JSON.stringify(payload))

        expect(res.status).toBe(400)
        expect((await res.json()).details).toEqual(
            expect.arrayContaining([expect.objectContaining({ path: "trigger.replyTo.text" })]),
        )
    })

    it('does not send a supported trigger to the "unsupported" handler', async () => {
        const bot = new ScribblePubBot({ token: TOKEN })
        const unsupported = vi.fn(() => [])

        bot.on("chat.addressed", () => [{ type: "chat.putMessage", text: "handled" }])
        bot.on("unsupported", unsupported)

        const res = await postHook(bot, JSON.stringify(hookPayload()))

        expect(res.status).toBe(200)
        expect(unsupported).not.toHaveBeenCalled()
    })

    it("acknowledges a trigger type this SDK version doesn't support without handling it", async () => {
        const bot = new ScribblePubBot({ token: TOKEN })
        const seen = vi.fn()

        bot.on("hook", (trigger) => {
            seen(trigger.type)
            return []
        })

        const { room, timestamp, directUrl } = hookPayload().trigger
        const payload = JSON.stringify({
            trigger: { type: "chat.somethingNew", room, timestamp, directUrl },
        })

        const res = await postHook(bot, payload)

        expect(res.status).toBe(200)
        expect(await res.json()).toEqual({ actions: [] } as HookResponse)
        expect(seen).not.toHaveBeenCalled()
    })

    it("passes fields added by newer platform versions through to the handler", async () => {
        const bot = new ScribblePubBot({ token: TOKEN })
        const seen = vi.fn()

        bot.on("hook", (trigger) => {
            seen(trigger)
            return []
        })

        const { trigger } = hookPayload()
        const payload = JSON.stringify({
            trigger: { ...trigger, threadId: 42 },
            deliveryId: "abc",
        })

        const res = await postHook(bot, payload)

        expect(res.status).toBe(200)
        expect(seen).toHaveBeenCalledWith(expect.objectContaining({ threadId: 42 }))
    })

    it("prefers a handler registered for the trigger type over the catch-all", async () => {
        const bot = new ScribblePubBot({ token: TOKEN })
        const catchAll = vi.fn()

        bot.on("chat.addressed", (trigger) => [
            { type: "chat.putMessage", text: `Hi, ${trigger.username}!` },
        ])
        bot.on("hook", () => {
            catchAll()
            return []
        })

        const res = await postHook(bot, JSON.stringify(hookPayload()))

        expect(res.status).toBe(200)
        expect(await res.json()).toEqual({
            actions: [{ type: "chat.putMessage", text: "Hi, TheBestArtist!" }],
        } as HookResponse)
        expect(catchAll).not.toHaveBeenCalled()
    })

    it("reports the offending field of a supported trigger that doesn't match its schema", async () => {
        const bot = new ScribblePubBot({ token: TOKEN })
        bot.on("hook", () => [])

        const { text, ...rest } = hookPayload().trigger
        const res = await postHook(bot, JSON.stringify({ trigger: rest }))

        expect(res.status).toBe(400)

        const data = await res.json()
        expect(data.details).toEqual(
            expect.arrayContaining([expect.objectContaining({ path: "trigger.text" })]),
        )
    })

    it("rejects when no handler is registered", async () => {
        const bot = new ScribblePubBot({ token: TOKEN })

        const res = await postHook(bot, JSON.stringify(hookPayload()))

        expect(res.status).toBe(501)
    })

    it("rejects when the handler returns invalid actions", async () => {
        const bot = new ScribblePubBot({ token: TOKEN })
        // @ts-expect-error intentionally returning a malformed action to test the guardrail
        bot.on("hook", () => [{ type: "chat.putMessage" }])

        const res = await postHook(bot, JSON.stringify(hookPayload()))

        expect(res.status).toBe(500)

        const data = await res.json()
        expect(data.error).toBe("handler returned invalid actions")
        expect(data.details).toEqual(
            expect.arrayContaining([expect.objectContaining({ path: "actions.0.text" })]),
        )
    })
})

describe("menus", () => {
    it('delivers a button press to the "button.pressed" handler, payload and memory', async () => {
        const bot = new ScribblePubBot({ token: TOKEN })
        const pressed = vi.fn()
        bot.on("button.pressed", (trigger) => {
            pressed(trigger)
            return [
                { type: "sp.setPlayhead", layerLocalId: 7, playhead: 0.5 },
                { type: "sp.setMemory", memory: { dice: [7] } },
                {
                    type: "sp.setMenu",
                    buttons: [{ id: "roll", label: "Roll", payload: trigger.payload }],
                },
            ]
        })
        const payload = {
            trigger: {
                type: "button.pressed",
                room: "main",
                timestamp: 1779999999,
                directUrl: "https://eu.scribble.pub",
                username: "TheBestArtist",
                userId: "uK3n9Qw2zL",
                recipientKey: "uK3n9Qw2zL.tb8c1a.Zk3Lq0Xw9RtP2mVb7Ht2Nc",
                buttonId: "roll",
                payload: { die: 7 },
                source: { participantMenu: {} },
                spSession: 1764590000,
                spMemory: { dice: [7] },
                permissions: ["chat.write", "room.read", "sp.draw", "sp.see"],
                triggerId: "t9f3Kq0Lz2mA",
                attempt: 2,
            },
        }

        const res = await postHook(bot, JSON.stringify(payload))

        expect(res.status).toBe(200)
        expect(pressed).toHaveBeenCalledWith(payload.trigger)
        expect((await res.json()).actions).toHaveLength(3)
    })

    it("delivers a chat button press and answers with chat buttons", async () => {
        const bot = new ScribblePubBot({ token: TOKEN })
        const pressed = vi.fn()
        bot.on("button.pressed", (trigger) => {
            pressed(trigger)
            return [
                { type: "chat.setButtons", localId: 5, buttons: [] },
                {
                    type: "chat.putMessage",
                    text: "Your word: banana",
                    localId: 6,
                    visibleTo: [trigger.recipientKey],
                    visibleToPrivileged: true,
                    buttons: [
                        { id: "skip", label: "Skip", payload: { round: 3 } },
                        { id: "end", label: "End", visibleToPrivileged: true },
                    ],
                },
            ]
        })
        const payload = {
            trigger: {
                type: "button.pressed",
                room: "main",
                timestamp: 1779999999,
                directUrl: "https://eu.scribble.pub",
                username: "TheBestArtist",
                userId: "gK3n9Qw2zL",
                recipientKey: "gK3n9Qw2zL.tb8c1a.Zk3Lq0Xw9RtP2mVb7Ht2Nc",
                buttonId: "join",
                source: { chatMsg: { messageId: 812, localId: 5 } },
                spSession: 1764590000,
                permissions: ["chat.write", "room.read", "sp.see"],
                triggerId: "t9f3Kq0Lz2mA",
                attempt: 1,
            },
        }

        const res = await postHook(bot, JSON.stringify(payload))

        expect(res.status).toBe(200)
        expect(pressed).toHaveBeenCalledWith(payload.trigger)
        expect((await res.json()).actions).toHaveLength(2)
    })

    it("delivers a press of a chat command", async () => {
        const bot = new ScribblePubBot({ token: TOKEN })
        const pressed = vi.fn()
        bot.on("button.pressed", (trigger) => {
            pressed(trigger)
            return []
        })
        const payload = {
            trigger: {
                type: "button.pressed",
                room: "main",
                timestamp: 1779999999,
                directUrl: "https://eu.scribble.pub",
                username: "TheBestArtist",
                userId: "gK3n9Qw2zL",
                recipientKey: "gK3n9Qw2zL.tb8c1a.Zk3Lq0Xw9RtP2mVb7Ht2Nc",
                buttonId: "roll",
                payload: { do: "roll" },
                source: { chatCommands: {} },
                spSession: 1764590000,
                permissions: ["chat.write", "room.read", "sp.see"],
                triggerId: "t9f3Kq0Lz2mA",
                attempt: 1,
            },
        }

        const res = await postHook(bot, JSON.stringify(payload))

        expect(res.status).toBe(200)
        expect(pressed).toHaveBeenCalledWith(payload.trigger)
    })

    it("accepts chat commands", async () => {
        const bot = new ScribblePubBot({ token: TOKEN })
        bot.on("sp.resync", () => [
            {
                type: "chat.setCommands",
                commands: [
                    { id: "roll", label: "Roll", payload: { do: "roll" } },
                    { id: "help", label: "Help" },
                    {
                        id: "fill",
                        label: "Fill cells",
                        desc: "Fill cells with a theme",
                        text: "fill cells ‹1-5› with ‹theme›",
                    },
                    {
                        id: "model",
                        label: "Model",
                        text: "model ‹name›",
                        visibleToPrivileged: true,
                    },
                ],
            },
        ])
        const res = await postHook(
            bot,
            JSON.stringify({
                trigger: {
                    type: "sp.resync",
                    room: "main",
                    timestamp: 1779999999,
                    directUrl: "https://eu.scribble.pub",
                    reason: "cleared",
                    spSession: 1764590000,
                    permissions: ["chat.write", "room.read", "sp.see"],
                    triggerId: "t9f3Kq0Lz2mA",
                    attempt: 1,
                },
            }),
        )
        expect(res.status).toBe(200)
        expect((await res.json()).actions).toHaveLength(1)
    })

    it.each([
        [
            "too many chat buttons",
            {
                type: "chat.putMessage",
                text: "x",
                buttons: Array.from({ length: MAX_CHAT_BUTTONS + 1 }, (_, i) => ({
                    id: `b${i}`,
                    label: "B",
                })),
            },
        ],
        [
            "a repeated chat button",
            {
                type: "chat.setButtons",
                localId: 1,
                buttons: [
                    { id: "a", label: "A" },
                    { id: "a", label: "B" },
                ],
            },
        ],
        ["no one in visibleTo", { type: "chat.putMessage", text: "x", visibleTo: [] }],
        [
            "a malformed recipient key",
            { type: "chat.putMessage", text: "x", visibleTo: ["g1),hasPermission(x"] },
        ],
        [
            "a user ID in visibleTo",
            { type: "chat.putMessage", text: "x", visibleTo: ["gK3n9Qw2zL"] },
        ],
        [
            "a visibleToPrivileged that isn't a boolean",
            { type: "chat.putMessage", text: "x", visibleToPrivileged: "yes" },
        ],
        [
            "a chat button's visibleToPrivileged that isn't a boolean",
            {
                type: "chat.putMessage",
                text: "x",
                buttons: [{ id: "a", label: "A", visibleToPrivileged: 1 }],
            },
        ],
        ["chat.setButtons without localId", { type: "chat.setButtons", buttons: [] }],
        [
            "a command with both text and a payload",
            {
                type: "chat.setCommands",
                commands: [
                    { id: "fill", label: "Fill", text: "fill ‹cells›", payload: { do: "fill" } },
                ],
            },
        ],
        [
            "a repeated command",
            {
                type: "chat.setCommands",
                commands: [
                    { id: "a", label: "A", text: "a" },
                    { id: "a", label: "B", text: "b" },
                ],
            },
        ],
        [
            "too many commands",
            {
                type: "chat.setCommands",
                commands: Array.from({ length: MAX_CHAT_COMMANDS + 1 }, (_, i) => ({
                    id: `c${i}`,
                    label: "C",
                    text: "c",
                })),
            },
        ],
        [
            "a command with blank text",
            { type: "chat.setCommands", commands: [{ id: "a", label: "A", text: " " }] },
        ],
    ])("refuses %s", async (_, action) => {
        const bot = new ScribblePubBot({ token: TOKEN })
        bot.on("button.pressed", () => [action as Action])
        const res = await postHook(
            bot,
            JSON.stringify({
                trigger: {
                    type: "button.pressed",
                    room: "main",
                    timestamp: 1779999999,
                    directUrl: "https://eu.scribble.pub",
                    username: "a",
                    userId: "uK3n9Qw2zL",
                    recipientKey: "uK3n9Qw2zL.tb8c1a.Zk3Lq0Xw9RtP2mVb7Ht2Nc",
                    buttonId: "join",
                    source: { participantMenu: {} },
                    spSession: 1764590000,
                    permissions: ["chat.write", "room.read", "sp.see"],
                    triggerId: "t9f3Kq0Lz2mA",
                    attempt: 1,
                },
            }),
        )
        expect((await res.json()).error).toBe("handler returned invalid actions")
    })

    it("accepts chat.addMessage, the old name of chat.putMessage", async () => {
        const bot = new ScribblePubBot({ token: TOKEN })
        const old: Action = {
            type: "chat.addMessage",
            text: "hi",
            localId: 3,
            buttons: [{ id: "a", label: "A" }],
        }
        bot.on("button.pressed", () => [old])
        const res = await postHook(
            bot,
            JSON.stringify({
                trigger: {
                    type: "button.pressed",
                    room: "main",
                    timestamp: 1779999999,
                    directUrl: "https://eu.scribble.pub",
                    username: "a",
                    userId: "uK3n9Qw2zL",
                    recipientKey: "uK3n9Qw2zL.tb8c1a.Zk3Lq0Xw9RtP2mVb7Ht2Nc",
                    buttonId: "join",
                    source: { participantMenu: {} },
                    spSession: 1764590000,
                    permissions: ["chat.write", "room.read", "sp.see"],
                    triggerId: "t9f3Kq0Lz2mA",
                    attempt: 1,
                },
            }),
        )
        expect(res.status).toBe(200)
        expect((await res.json()).actions).toEqual([old])
    })

    it('delivers a canvas replacement to the "sp.resync" handler', async () => {
        const bot = new ScribblePubBot({ token: TOKEN })
        bot.on("sp.resync", (trigger) => [
            {
                type: "sp.setMenu",
                buttons: [{ id: "add", label: `Add a die to ${trigger.spSession}` }],
            },
        ])
        const res = await postHook(
            bot,
            JSON.stringify({
                trigger: {
                    type: "sp.resync",
                    reason: "restored",
                    room: "main",
                    timestamp: 1,
                    directUrl: AP,
                    spSession: 42,
                    permissions: ["chat.write", "room.read", "sp.draw", "sp.see"],
                    triggerId: "t9f3Kq0Lz2mA",
                    attempt: 1,
                },
            }),
        )
        expect(res.status).toBe(200)
        expect((await res.json()).actions[0].buttons[0].label).toBe("Add a die to 42")
    })

    it("delivers room.added and room.removed to their handlers", async () => {
        const bot = new ScribblePubBot({ token: TOKEN })
        const removed = vi.fn()

        bot.on("room.added", (trigger) => {
            if (!trigger.permissions.includes("sp.draw")) {
                return [{ type: "chat.putMessage", text: "chat only" }]
            }
            return [{ type: "sp.setMenu", buttons: [{ id: "draw", label: "Draw" }] }]
        })
        bot.on("room.removed", (trigger) => {
            removed(trigger.room, trigger.permissions)
            return undefined
        })

        const addedRes = await postHook(
            bot,
            JSON.stringify({
                trigger: {
                    type: "room.added",
                    room: "studio",
                    timestamp: 1,
                    directUrl: AP,
                    spSession: 42,
                    permissions: ["chat.write", "room.read", "sp.draw", "sp.see"],
                    triggerId: "t1",
                    attempt: 1,
                },
            }),
        )
        expect(addedRes.status).toBe(200)
        expect((await addedRes.json()).actions[0].type).toBe("sp.setMenu")

        const removedRes = await postHook(
            bot,
            JSON.stringify({
                trigger: {
                    type: "room.removed",
                    room: "studio",
                    timestamp: 2,
                    directUrl: AP,
                    permissions: [],
                    triggerId: "t2",
                    attempt: 1,
                },
            }),
        )
        expect(removedRes.status).toBe(200)
        expect(await removedRes.json()).toEqual({ actions: [] })
        expect(removed).toHaveBeenCalledWith("studio", [])
    })

    it("accepts memory writes", async () => {
        const fetchMock = vi.fn<typeof fetch>(async () => Response.json({ ok: true }))
        vi.stubGlobal("fetch", fetchMock)
        const bot = new ScribblePubBot({ token: TOKEN })
        await bot.sendActions("main", [
            { type: "sp.setMemory", memory: { dice: [1, 2], turn: null }, rev: 3 },
            { type: "sp.setMemory", memory: null },
        ])
        expect(fetchMock).toHaveBeenCalledOnce()
        vi.unstubAllGlobals()
    })

    it("accepts a hotspot that opens the menu", async () => {
        const fetchMock = vi.fn<typeof fetch>(async () => Response.json({ ok: true }))
        vi.stubGlobal("fetch", fetchMock)
        const bot = new ScribblePubBot({ token: TOKEN })
        const hotspot = { x: 990, y: 690, width: 10, height: 10 }
        await bot.sendActions("main", [
            { type: "sp.setMenu", buttons: [{ id: "a", label: "A" }], hotspot },
        ])
        const body = JSON.parse(fetchMock.mock.calls[0]?.[1]?.body as string)
        expect(body.actions[0].hotspot).toEqual(hotspot)
        vi.unstubAllGlobals()
    })

    it("accepts showTo on every kind of button, and not one that names no one", async () => {
        const fetchMock = vi.fn<typeof fetch>(async () => Response.json({ ok: true }))
        vi.stubGlobal("fetch", fetchMock)
        const bot = new ScribblePubBot({ token: TOKEN })
        const button = { id: "a", label: "A", showTo: ["notPlaying", "privileged"] as ShowTo[] }
        await bot.sendActions("main", [
            { type: "sp.setMenu", buttons: [button] },
            { type: "chat.putMessage", text: "Hi", buttons: [button] },
            { type: "chat.setCommands", commands: [button] },
        ])
        const body = JSON.parse(fetchMock.mock.calls[0]?.[1]?.body as string)
        expect(body.actions[0].buttons[0].showTo).toEqual(["notPlaying", "privileged"])
        for (const showTo of [[], ["everyone"]] as unknown as ShowTo[][]) {
            await expect(
                bot.sendActions("main", [{ type: "sp.setMenu", buttons: [{ ...button, showTo }] }]),
            ).rejects.toThrow()
        }
        vi.unstubAllGlobals()
    })

    it("rejects menus, memories and playheads that the platform does", async () => {
        const bot = new ScribblePubBot({ token: TOKEN })
        const bad: unknown[] = [
            {
                type: "sp.setMenu",
                buttons: [
                    { id: "a", label: "A" },
                    { id: "a", label: "B" },
                ],
            },
            { type: "sp.setMenu", buttons: [{ id: "a b", label: "A" }] },
            { type: "sp.setMenu", buttons: [{ id: "a", label: "  " }] },
            { type: "sp.setMenu", buttons: [{ id: "a", label: "A", payload: "x".repeat(1023) }] },
            {
                type: "sp.setMenu",
                buttons: [],
                hotspot: { x: 0, y: 0, width: 50, height: 50 },
            },
            {
                type: "sp.setMenu",
                buttons: [{ id: "a", label: "A" }],
                hotspot: { x: 0, y: 0, width: 9, height: 50 },
            },
            {
                type: "sp.setMenu",
                buttons: [{ id: "a", label: "A" }],
                hotspot: { x: 980, y: 0, width: 50, height: 50 },
            },
            { type: "sp.setMemory", memory: "x".repeat(8191) },
            { type: "sp.setMemory", memory: 1, rev: -1 },
            { type: "sp.setMemory" },
            { type: "sp.setPlayhead", layerLocalId: 1, playhead: 1 },
            { type: "sp.setPlayhead", layerLocalId: 1, playhead: 0.5, frameLocalId: 2 },
            { type: "sp.setPlayhead", playhead: 0.5 },
        ]
        for (const action of bad) {
            await expect(
                bot.sendActions("main", [action as Action]),
                JSON.stringify(action),
            ).rejects.toThrow(ScribblePubValidationError)
        }
    })
})

describe("registerWebhook", () => {
    afterEach(() => {
        vi.unstubAllGlobals()
    })

    function stubFetch(response: Response) {
        const fetchMock = vi.fn<typeof fetch>(async (url) => {
            if (!response.url) Object.defineProperty(response, "url", { value: url.toString() })
            return response
        })
        vi.stubGlobal("fetch", fetchMock)
        return fetchMock
    }

    it("posts the URL to the register endpoint with the bot token", async () => {
        const fetchMock = stubFetch(Response.json({ ok: true }))
        const bot = new ScribblePubBot({ token: TOKEN })

        await bot.registerWebhook("https://example.com/hook")

        expect(fetchMock).toHaveBeenCalledTimes(1)
        const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]
        expect(url).toBe("https://scribble.pub/api/v0/bot/webhook/register")
        expect(init.method).toBe("POST")
        expect(new Headers(init.headers).get("authorization")).toBe(`Bearer ${TOKEN}`)
        expect(JSON.parse(init.body as string)).toEqual({ url: "https://example.com/hook" })
    })

    it("targets a custom baseUrl and trims its trailing slash", async () => {
        const fetchMock = stubFetch(Response.json({ ok: true }))
        const bot = new ScribblePubBot({ token: TOKEN, baseUrl: "http://localhost:8080/" })

        await bot.registerWebhook("http://localhost:3005/webhook")

        expect(fetchMock.mock.calls[0]?.[0]).toBe(
            "http://localhost:8080/api/v0/bot/webhook/register",
        )
    })

    it("rejects a malformed URL without hitting the network", async () => {
        const fetchMock = stubFetch(Response.json({ ok: true }))
        const bot = new ScribblePubBot({ token: TOKEN })

        await expect(bot.registerWebhook("not-a-url")).rejects.toThrow(/invalid webhook URL/)
        await expect(bot.registerWebhook("ftp://example.com/hook")).rejects.toThrow(
            /invalid webhook URL/,
        )
        expect(fetchMock).not.toHaveBeenCalled()
    })

    it("throws a ScribblePubApiError carrying the platform's status and body", async () => {
        stubFetch(
            new Response("Bad Request: url must start with http:// or https://\n", {
                status: 400,
                headers: { "Content-Type": "text/plain; charset=utf-8" },
            }),
        )
        const bot = new ScribblePubBot({ token: TOKEN })

        const error = await bot.registerWebhook("https://example.com/hook").catch((e) => e)

        expect(error).toBeInstanceOf(ScribblePubApiError)
        expect(error.status).toBe(400)
        expect(error.body).toBe("Bad Request: url must start with http:// or https://")
        expect(error.message).toBe(
            "failed to register webhook: https://scribble.pub/api/v0/bot/webhook/register" +
                " returned 400 Bad Request: url must start with http:// or https://",
        )
    })

    it("falls back to the status text when the error body is empty", async () => {
        stubFetch(new Response("", { status: 502, statusText: "Bad Gateway" }))
        const bot = new ScribblePubBot({ token: TOKEN })

        const error = await bot.registerWebhook("https://example.com/hook").catch((e) => e)

        expect(error).toBeInstanceOf(ScribblePubApiError)
        expect(error.status).toBe(502)
        expect(error.body).toBe("Bad Gateway")
    })
})

describe("sendActions", () => {
    const HELLO = [{ type: "chat.putMessage", text: "hi" }] as const satisfies Action[]

    afterEach(() => {
        vi.unstubAllGlobals()
    })

    /** A 2xx response that `fetch` produced after following a redirect to `finalUrl` */
    function redirectedTo(finalUrl: string): Response {
        const res = Response.json({ ok: true })
        Object.defineProperty(res, "redirected", { value: true })
        Object.defineProperty(res, "url", { value: finalUrl })
        return res
    }

    function stubFetch(...responses: Response[]) {
        let call = 0
        const fetchMock = vi.fn<typeof fetch>(async (url) => {
            const res = responses[Math.min(call, responses.length - 1)]
            call++
            if (res && !res.url) Object.defineProperty(res, "url", { value: url.toString() })
            return res as Response
        })
        vi.stubGlobal("fetch", fetchMock)
        return fetchMock
    }

    it("posts to the pre-filled region for a known room, not the configured baseUrl", async () => {
        const fetchMock = stubFetch(Response.json({ ok: true }))
        const bot = new ScribblePubBot({ token: TOKEN, baseUrl: "https://scribble.pub" })

        await bot.sendActions("main", [...HELLO])

        const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]
        expect(url).toBe("https://eu.scribble.pub/api/v0/room/main/actions")
        expect(init.method).toBe("POST")
        expect(new Headers(init.headers).get("authorization")).toBe(`Bearer ${TOKEN}`)
        expect(JSON.parse(init.body as string)).toEqual({ actions: [...HELLO] })
    })

    it("looks the room up case-insensitively", async () => {
        const fetchMock = stubFetch(Response.json({ ok: true }))
        const bot = new ScribblePubBot({ token: TOKEN })

        await bot.sendActions("MAIN", [...HELLO])

        expect(fetchMock.mock.calls[0]?.[0]).toBe(
            "https://eu.scribble.pub/api/v0/room/MAIN/actions",
        )
    })

    it("does not use the production instance table when baseUrl points elsewhere", async () => {
        const fetchMock = stubFetch(Response.json({ ok: true }))
        const bot = new ScribblePubBot({ token: TOKEN, baseUrl: "http://local.scribble.pub" })

        await bot.sendActions("main", [...HELLO])

        // Seeding production origins here would reach past the local instance into production.
        expect(fetchMock.mock.calls[0]?.[0]).toBe(
            "http://local.scribble.pub/api/v0/room/main/actions",
        )
    })

    it("falls back to baseUrl for an unknown room", async () => {
        const fetchMock = stubFetch(Response.json({ ok: true }))
        const bot = new ScribblePubBot({ token: TOKEN, baseUrl: "https://scribble.pub" })

        await bot.sendActions("brand-new-room", [...HELLO])

        expect(fetchMock.mock.calls[0]?.[0]).toBe(
            "https://scribble.pub/api/v0/room/brand-new-room/actions",
        )
    })

    it("escapes the room id", async () => {
        const fetchMock = stubFetch(Response.json({ ok: true }))
        const bot = new ScribblePubBot({ token: TOKEN, baseUrl: "https://scribble.pub" })

        await bot.sendActions("art/room #2", [...HELLO])

        expect(fetchMock.mock.calls[0]?.[0]).toBe(
            "https://scribble.pub/api/v0/room/art%2Froom%20%232/actions",
        )
    })

    it("routes later calls to the region learned from a hook", async () => {
        const fetchMock = stubFetch(Response.json({ ok: true }))
        const bot = new ScribblePubBot({ token: TOKEN, baseUrl: "https://scribble.pub" })
        bot.on("hook", () => undefined)

        const payload = JSON.stringify(hookPayload({ room: "Quiet", directUrl: AP }))
        await postHook(bot, payload)

        await bot.sendActions("quiet", [...HELLO])

        expect(fetchMock.mock.calls[0]?.[0]).toBe(`${AP}/api/v0/room/quiet/actions`)
    })

    it("rejects malformed actions without hitting the network", async () => {
        const fetchMock = stubFetch(Response.json({ ok: true }))
        const bot = new ScribblePubBot({ token: TOKEN })

        await expect(
            // @ts-expect-error intentionally malformed to test the guardrail
            bot.sendActions("main", [{ type: "chat.putMessage" }]),
        ).rejects.toThrow(/invalid actions: actions\.0\.text/)
        expect(fetchMock).not.toHaveBeenCalled()
    })

    it("rejects a reply naming both messageId and localId", async () => {
        const fetchMock = stubFetch(Response.json({ ok: true }))
        const bot = new ScribblePubBot({ token: TOKEN })

        await expect(
            bot.sendActions("main", [
                { type: "chat.putMessage", text: "hi", replyTo: { messageId: 1, localId: 2 } },
            ]),
        ).rejects.toThrow(/give either messageId or localId, not both/)
        expect(fetchMock).not.toHaveBeenCalled()
    })

    it("rejects a reply naming no target at all", async () => {
        const bot = new ScribblePubBot({ token: TOKEN })

        await expect(
            bot.sendActions("main", [{ type: "chat.putMessage", text: "hi", replyTo: {} }]),
        ).rejects.toThrow(/one of messageId or localId is required/)
    })

    it("rejects a half-specified quote", async () => {
        const bot = new ScribblePubBot({ token: TOKEN })

        await expect(
            bot.sendActions("main", [
                { type: "chat.putMessage", text: "hi", replyTo: { messageId: 1, quoteStart: 3 } },
            ]),
        ).rejects.toThrow(/quoteStart and quoteLength must be given together/)
    })

    it("rejects a local ID that JSON would round on its way back", async () => {
        const fetchMock = stubFetch(Response.json({ ok: true }))
        const bot = new ScribblePubBot({ token: TOKEN })

        await expect(
            bot.sendActions("main", [
                { type: "chat.putMessage", text: "hi", localId: MAX_LOCAL_ID + 2 },
            ]),
        ).rejects.toThrow(/invalid actions: actions\.0\.localId/)
        expect(fetchMock).not.toHaveBeenCalled()
    })

    it("sends drawing actions specified by local IDs", async () => {
        const fetchMock = stubFetch(Response.json({ ok: true }))
        const bot = new ScribblePubBot({ token: TOKEN })
        const line: ScratchpadObjectPayload = {
            objectType: "line.floats",
            rgba: 0xff0000ff,
            lineWidth: 2,
            points: [10, 10, 90, 90],
        }
        const actions = [
            {
                type: "sp.putLayer",
                localId: 1,
                frameLocalIds: [1, 2, 1],
                position: { at: "below", layerId: FOREGROUND_LAYER_ID },
                drawRefs: ["uaHxHCOMXo", "gAbCdEfGhI"],
                modRefs: [],
            },
            {
                type: "sp.putObject",
                localId: 1,
                frameLocalId: 2,
                ...line,
            },
            { type: "sp.putObject", localId: 2, frameId: BACKGROUND_FRAME_ID, ...line },
            { type: "sp.removeObject", localId: 3 },
            { type: "sp.removeLayer", localId: 4 },
        ] as const satisfies Action[]

        await bot.sendActions("main", [...actions])

        const [, init] = fetchMock.mock.calls[0] as [string, RequestInit]
        expect(JSON.parse(init.body as string)).toEqual({ actions })
    })

    it.each([
        ["a missing local ID", { type: "sp.removeObject" }, /actions\.0\.localId/],
        ["a zero local ID", { type: "sp.removeLayer", localId: 0 }, /actions\.0\.localId/],
        [
            "an empty frame program",
            { type: "sp.putLayer", localId: 1, frameLocalIds: [] },
            /frameLocalIds/,
        ],
        [
            "a position above nothing",
            { type: "sp.putLayer", localId: 1, frameLocalIds: [1], position: { at: "above" } },
            /position above takes exactly one of layerId or layerLocalId/,
        ],
        [
            "a layer for the top",
            {
                type: "sp.putLayer",
                localId: 1,
                frameLocalIds: [1],
                position: { at: "top", layerLocalId: 2 },
            },
            /position at top takes no layer/,
        ],
        [
            "a negative layer ID",
            {
                type: "sp.putLayer",
                localId: 1,
                frameLocalIds: [1],
                position: { at: "above", layerId: -1 },
            },
            /actions\.0\.position\.layerId/,
        ],
        [
            "a frame named both ways",
            {
                type: "sp.putObject",
                localId: 1,
                frameId: 0,
                frameLocalId: 1,
                objectType: "line.floats",
                rgba: 255,
                lineWidth: 2,
                points: [1, 2],
            },
            /give exactly one of frameId or frameLocalId/,
        ],
        [
            "an odd number of coordinates",
            {
                type: "sp.putObject",
                localId: 1,
                frameId: 0,
                objectType: "line.floats",
                rgba: 255,
                lineWidth: 2,
                points: [1, 2, 3],
            },
            /\[x, y] pairs/,
        ],
        [
            "a color beyond 32 bits",
            {
                type: "sp.putObject",
                localId: 1,
                frameId: 0,
                objectType: "line.floats",
                rgba: 2 ** 32,
                lineWidth: 2,
                points: [1, 2],
            },
            /actions\.0\.rgba/,
        ],
    ])("rejects %s without hitting the network", async (_, action, error) => {
        const fetchMock = stubFetch(Response.json({ ok: true }))
        const bot = new ScribblePubBot({ token: TOKEN })

        await expect(bot.sendActions("main", [action as Action])).rejects.toThrow(error)
        expect(fetchMock).not.toHaveBeenCalled()
    })

    it("rejects a frame local ID given to two layers in one request", async () => {
        const fetchMock = stubFetch(Response.json({ ok: true }))
        const bot = new ScribblePubBot({ token: TOKEN })

        await expect(
            bot.sendActions("main", [
                { type: "sp.putLayer", localId: 1, frameLocalIds: [1, 2] },
                { type: "sp.putLayer", localId: 2, frameLocalIds: [2] },
            ]),
        ).rejects.toThrow(/actions\.1\.frameLocalIds frame 2 belongs to layer 1/)
        expect(fetchMock).not.toHaveBeenCalled()

        // Freed by a new program, or by removing the layer.
        await bot.sendActions("main", [
            { type: "sp.putLayer", localId: 1, frameLocalIds: [1, 2] },
            { type: "sp.putLayer", localId: 1, frameLocalIds: [1] },
            { type: "sp.putLayer", localId: 2, frameLocalIds: [2] },
            { type: "sp.removeLayer", localId: 1 },
            { type: "sp.putLayer", localId: 3, frameLocalIds: [1] },
        ])
        expect(fetchMock).toHaveBeenCalledOnce()
    })

    it("rejects requests over the size limits without hitting the network", async () => {
        const fetchMock = stubFetch(Response.json({ ok: true }))
        const bot = new ScribblePubBot({ token: TOKEN })
        const remove = { type: "sp.removeObject", localId: 1 } as const
        const line = {
            type: "sp.putObject",
            localId: 1,
            frameId: 0,
            objectType: "line.floats",
            rgba: 255,
            lineWidth: 2,
            points: new Array(4000).fill(123456.789),
        } as const

        await expect(
            bot.sendActions("main", new Array(MAX_ACTIONS + 1).fill(remove)),
        ).rejects.toThrow(/invalid actions: actions/)
        await expect(bot.sendActions("main", new Array(300).fill(line))).rejects.toThrow(
            /more than 4194304/,
        )
        expect(fetchMock).not.toHaveBeenCalled()

        await bot.sendActions("main", new Array(MAX_ACTIONS).fill(remove))
        expect(fetchMock).toHaveBeenCalledOnce()
    })

    it("accepts sp.clear anywhere, with a session", async () => {
        const fetchMock = stubFetch(Response.json({ ok: true }))
        const bot = new ScribblePubBot({ token: TOKEN })

        await expect(
            bot.sendActions("main", [{ type: "sp.clear" } as unknown as Action]),
        ).rejects.toThrow(/session/)
        expect(fetchMock).not.toHaveBeenCalled()

        await bot.sendActions("main", [
            { type: "sp.clear", session: 1784975936 },
            { type: "sp.checkSession", session: 1784975936 },
            { type: "sp.removeObject", localId: 1 },
        ])
        expect(fetchMock).toHaveBeenCalledOnce()
    })

    it("accepts sp.checkSession only before the other drawing actions", async () => {
        const fetchMock = stubFetch(Response.json({ ok: true }))
        const bot = new ScribblePubBot({ token: TOKEN })
        const check = { type: "sp.checkSession", session: 1784975936 } as const

        await expect(
            bot.sendActions("main", [{ type: "sp.removeObject", localId: 1 }, check]),
        ).rejects.toThrow(/actions\.1\.type sp\.checkSession must come before/)
        expect(fetchMock).not.toHaveBeenCalled()

        // Chat actions don't count.
        await bot.sendActions("main", [
            { type: "chat.putMessage", text: "hi" },
            check,
            { type: "sp.removeObject", localId: 1 },
        ])
        expect(fetchMock).toHaveBeenCalledOnce()
    })

    it("throws a catchable ScribblePubValidationError listing every bad field", async () => {
        const bot = new ScribblePubBot({ token: TOKEN })

        const error = await bot
            // @ts-expect-error intentionally malformed to test the guardrail
            .sendActions("main", [{ type: "chat.putMessage" }, { type: "nope", text: "x" }])
            .catch((e) => e)

        expect(error).toBeInstanceOf(ScribblePubValidationError)
        expect(error.errors.map((e: ValidationError) => e.path)).toEqual(
            expect.arrayContaining(["actions.0.text", "actions.1.type"]),
        )
        // The message still leads with the first failure, as it did before.
        expect(error.message).toMatch(/^invalid actions: actions\.0\.text/)
    })

    it("reports an empty room as a validation error", async () => {
        const fetchMock = stubFetch(Response.json({ ok: true }))
        const bot = new ScribblePubBot({ token: TOKEN })

        const error = await bot.sendActions("   ", [...HELLO]).catch((e) => e)

        expect(error).toBeInstanceOf(ScribblePubValidationError)
        expect(error.errors).toEqual([{ path: "room", message: "room is required" }])
        expect(fetchMock).not.toHaveBeenCalled()
    })

    it.each([
        [403, "Forbidden: no permission to add a message"],
        [404, "Not Found: no such room"],
    ])("receives the %i error from the room endpoint", async (status, body) => {
        stubFetch(new Response(`${body}\n`, { status }))
        const bot = new ScribblePubBot({ token: TOKEN })

        const error = await bot.sendActions("main", [...HELLO]).catch((e) => e)

        expect(error).toBeInstanceOf(ScribblePubApiError)
        expect(error.status).toBe(status)
        expect(error.body).toBe(body)
        expect(error.message).toBe(
            `failed to send actions: https://eu.scribble.pub/api/v0/room/main/actions returned ${status} ${body}`,
        )
    })

    it("unwraps a JSON error", async () => {
        stubFetch(Response.json({ error: "Room is not found" }, { status: 404 }))
        const bot = new ScribblePubBot({ token: TOKEN })

        const error = await bot.sendActions("main", [...HELLO]).catch((e) => e)

        expect(error).toBeInstanceOf(ScribblePubApiError)
        expect(error.status).toBe(404)
        expect(error.body).toBe("Room is not found")
        expect(error.message).toBe(
            "failed to send actions: https://eu.scribble.pub/api/v0/room/main/actions" +
                " returned 404 Room is not found",
        )
    })

    it("keeps the raw body when JSON contains no usable error field", async () => {
        stubFetch(new Response(`{"code":17}`, { status: 500 }))
        const bot = new ScribblePubBot({ token: TOKEN })

        const error = await bot.sendActions("main", [...HELLO]).catch((e) => e)

        expect(error.body).toBe(`{"code":17}`)
    })

    it("caches only the redirect origin, dropping its path and one-shot credential", async () => {
        const fetchMock = stubFetch(
            redirectedTo(`${AP}/api/v0/room/quiet/actions?t=ttl-token`),
            Response.json({ ok: true }),
        )
        const bot = new ScribblePubBot({ token: TOKEN, baseUrl: "https://scribble.pub" })

        await bot.sendActions("quiet", [...HELLO])
        await bot.sendActions("quiet", [...HELLO])

        expect(fetchMock.mock.calls[1]?.[0]).toBe(`${AP}/api/v0/room/quiet/actions`)
    })

    it("follows a real cross-origin 307, which drops the Authorization header", async () => {
        const served: {
            url: string | undefined
            method: string | undefined
            body: string
            auth: string | undefined
        }[] = []
        const region = createServer((req, res) => {
            let body = ""
            req.on("data", (c) => {
                body += c
            })
            req.on("end", () => {
                served.push({
                    url: req.url,
                    method: req.method,
                    body,
                    auth: req.headers.authorization,
                })
                res.writeHead(200, { "content-type": "application/json" })
                res.end(`{"ok":true}`)
            })
        })
        await new Promise<void>((r) => region.listen(0, "127.0.0.1", () => r()))
        const regionPort = (region.address() as AddressInfo).port

        const replica = createServer((req, res) => {
            res.writeHead(307, {
                location: `http://127.0.0.1:${regionPort}${req.url}?et=ttl-token`,
            })
            res.end()
        })
        await new Promise<void>((r) => replica.listen(0, "127.0.0.1", () => r()))
        const replicaPort = (replica.address() as AddressInfo).port

        try {
            const bot = new ScribblePubBot({
                token: TOKEN,
                baseUrl: `http://127.0.0.1:${replicaPort}`,
            })

            await bot.sendActions("unknown-room", [...HELLO])

            expect(served).toHaveLength(1)
            expect(served[0]?.method).toBe("POST")
            expect(JSON.parse(served[0]?.body ?? "{}")).toEqual({ actions: [...HELLO] })
            // The bearer token does not survive the hop; the URL credential is what authenticates.
            expect(served[0]?.auth).toBeUndefined()
            expect(served[0]?.url).toContain("et=ttl-token")
        } finally {
            region.close()
            replica.close()
        }
    })
})

describe("canvas area claiming", () => {
    afterEach(() => {
        vi.unstubAllGlobals()
    })

    it("claims, lists, and releases areas and caches 307 redirects", async () => {
        const fetchMock = vi
            .fn()
            .mockResolvedValueOnce({
                ok: true,
                status: 200,
                redirected: true,
                url: `${AP}/api/v0/room/custom/scratchpad/area?et=secret`,
                json: async () => ({
                    spSession: 42,
                    granted: AREAS.TOP_RIGHT,
                    expiresAt: 1764591800,
                    occupied: [
                        { ...AREAS.TOP_LEFT, expiresAt: 1764591000 },
                        { ...AREAS.TOP_RIGHT, mine: true, expiresAt: 1764591800 },
                    ],
                }),
            })
            .mockResolvedValueOnce({
                ok: true,
                status: 200,
                redirected: false,
                url: `${AP}/api/v0/room/custom/scratchpad/areas`,
                json: async () => ({
                    spSession: 42,
                    areas: [{ ...AREAS.TOP_RIGHT, mine: true, expiresAt: 1764591800 }],
                }),
            })
            .mockResolvedValueOnce({
                ok: true,
                status: 200,
                redirected: false,
                url: `${AP}/api/v0/room/custom/scratchpad/area?session=42`,
            })
        vi.stubGlobal("fetch", fetchMock)

        const bot = new ScribblePubBot({ token: TOKEN })

        const claimed = await bot.claimArea("custom", [AREAS.TOP_LEFT, AREAS.TOP_RIGHT], {
            session: 42,
            ttlSeconds: 1800,
        })
        expect(claimed.granted).toEqual(AREAS.TOP_RIGHT)
        expect(fetchMock).toHaveBeenNthCalledWith(
            1,
            "https://scribble.pub/api/v0/room/custom/scratchpad/area",
            expect.objectContaining({
                method: "POST",
                body: JSON.stringify({
                    areas: [AREAS.TOP_LEFT, AREAS.TOP_RIGHT],
                    session: 42,
                    ttlSeconds: 1800,
                }),
            }),
        )

        const listed = await bot.getClaimedAreas("custom")
        expect(listed.areas).toHaveLength(1)
        expect(fetchMock).toHaveBeenNthCalledWith(
            2,
            `${AP}/api/v0/room/custom/scratchpad/areas`,
            expect.objectContaining({
                headers: expect.objectContaining({ Authorization: `Bearer ${TOKEN}` }),
            }),
        )

        await bot.releaseArea("custom", { session: 42 })
        expect(fetchMock).toHaveBeenNthCalledWith(
            3,
            `${AP}/api/v0/room/custom/scratchpad/area?session=42`,
            expect.objectContaining({ method: "DELETE" }),
        )
    })

    it("rejects invalid area claims locally before calling fetch", async () => {
        const fetchMock = vi.fn()
        vi.stubGlobal("fetch", fetchMock)

        const bot = new ScribblePubBot({ token: TOKEN })

        await expect(bot.claimArea("main", [])).rejects.toThrow(ScribblePubValidationError)
        await expect(bot.claimArea("main", [{ x: 10, y: 0, w: 4, h: 4 }])).rejects.toThrow(
            ScribblePubValidationError,
        )
        expect(fetchMock).not.toHaveBeenCalled()
    })

    it("surfaces 409 session conflict as ScribblePubApiError", async () => {
        const fetchMock = vi.fn().mockResolvedValueOnce({
            ok: false,
            status: 409,
            statusText: "Conflict",
            redirected: false,
            url: "https://eu.scribble.pub/api/v0/room/main/scratchpad/area",
            text: async () =>
                JSON.stringify({
                    error: "Conflict: the canvas session has changed",
                    spSession: 43,
                }),
        })
        vi.stubGlobal("fetch", fetchMock)

        const bot = new ScribblePubBot({ token: TOKEN })

        await expect(bot.claimArea("main", [AREAS.CENTER], { session: 42 })).rejects.toMatchObject({
            name: "ScribblePubApiError",
            status: 409,
        })
    })
})

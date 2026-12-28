import { z } from "zod"
import {
    type Action,
    AREA_GRID_SIZE,
    type ClaimAreaPayload,
    type HookRequest,
    type HookResponse,
    type IncomingTrigger,
    MAX_ACTIONS,
    MAX_AREA_CLAIM_TTL_SECONDS,
    MAX_AREA_PREFERENCES,
    MAX_BOT_GRANTS,
    MAX_CHAT_BUTTONS,
    MAX_CHAT_COMMAND_TEXT,
    MAX_CHAT_COMMANDS,
    MAX_LAYER_NAME,
    MAX_LAYER_REFS,
    MAX_MEMORY_BYTES,
    MAX_MENU_BUTTONS,
    MAX_MENU_PAYLOAD_BYTES,
    MAX_PAYLOAD_BYTES,
    MIN_AREA_CLAIM_TTL_SECONDS,
    MIN_HOTSPOT_SIZE,
    type PrivacyPolicyPayload,
    type RegisterWebhookPayload,
    type SupportedTriggerType,
} from "./schemas.js"

// A trigger's recipientKey: "<userId>.<expiry>.<mac>". The server checks the rest.
const RECIPIENT_KEY_PATTERN = /^(?=.{1,160}$)[A-Za-z0-9]+\.[0-9a-z]+\.[A-Za-z0-9]+$/

const baseFields = {
    room: z.string(),
    timestamp: z.number(),
    directUrl: z.string(),
}

const CANVAS_WIDTH = 1000
const CANVAS_HEIGHT = 700

// What every trigger from a room contains about the canvas (TriggerContext).
const contextFields = {
    spSession: z.number(),
    spMemory: z.json().optional(),
    permissions: z.array(z.string()),
    triggerId: z.string(),
    attempt: z.number().int().min(1),
}

// `.int()` already refuses anything outside the safe-integer range, which is exactly MAX_LOCAL_ID.
const localIdField = z
    .number()
    .int()
    .min(0)
    .optional()
    .transform((value) => (value ? value : undefined))

const chatFields = {
    ...baseFields,
    ...contextFields,
    username: z.string(),
    userId: z.string(),
    recipientKey: z.string(),
    privileged: z.boolean().optional(),
    messageId: z.number(),
    text: z.string(),
}

// Only ever delivered for a live parent, so everything but the conditional fields is required.
const RepliedMessageSchema = z.looseObject({
    messageId: z.number(),
    localId: localIdField,
    username: z.string(),
    userId: z.string(),
    text: z.string(),
    quoteStart: z.number().int().min(0).optional(),
    quoteText: z.string().optional(),
})

const ChatAddressedTriggerSchema = z.looseObject({
    ...chatFields,
    type: z.literal("chat.addressed"),
    replyToMessageId: z.number().optional(),
    replyTo: RepliedMessageSchema.optional(),
    replyWithheld: z.boolean().optional(),
})

const ButtonPressedTriggerSchema = z.looseObject({
    ...baseFields,
    ...contextFields,
    type: z.literal("button.pressed"),
    username: z.string(),
    userId: z.string(),
    recipientKey: z.string(),
    privileged: z.boolean().optional(),
    buttonId: z.string(),
    payload: z.json().optional(),
    source: z.looseObject({
        participantMenu: z.looseObject({}).optional(),
        chatMsg: z
            .looseObject({ messageId: z.number().int(), localId: z.number().int().optional() })
            .optional(),
        chatCommands: z.looseObject({}).optional(),
    }),
    granted: z.looseObject({ grantId: z.string(), grants: z.array(z.string()) }).optional(),
})

const SpResyncTriggerSchema = z.looseObject({
    ...baseFields,
    ...contextFields,
    type: z.literal("sp.resync"),
    reason: z.string(),
    grants: z
        .array(
            z.looseObject({ grantId: z.string(), userId: z.string(), grants: z.array(z.string()) }),
        )
        .optional(),
})

const PlayerMessagesTriggerSchema = z.looseObject({
    ...baseFields,
    ...contextFields,
    type: z.literal("chat.playerMessages"),
    messages: z.array(
        z.looseObject({
            messageId: z.number(),
            timestamp: z.number(),
            arrivedAt: z.number().optional(),
            text: z.string(),
            username: z.string(),
            userId: z.string(),
            recipientKey: z.string(),
            privileged: z.boolean().optional(),
        }),
    ),
})

const GrantRevokedTriggerSchema = z.looseObject({
    ...baseFields,
    ...contextFields,
    type: z.literal("control.revoked"),
    grantId: z.string(),
    userId: z.string(),
    reason: z.string(),
})

const LayerActivityTriggerSchema = z.looseObject({
    ...baseFields,
    ...contextFields,
    type: z.literal("sp.layerActivity"),
    layerLocalId: z.number(),
    grantId: z.string(),
    userId: z.string(),
})

const RoomAddedTriggerSchema = z.looseObject({
    ...baseFields,
    ...contextFields,
    type: z.literal("room.added"),
})

const RoomRemovedTriggerSchema = z.looseObject({
    ...baseFields,
    type: z.literal("room.removed"),
    permissions: z.array(z.string()),
    triggerId: z.string(),
    attempt: z.number().int().min(1),
})

const triggerSchemasByType: Record<SupportedTriggerType, z.ZodType> = {
    "chat.addressed": ChatAddressedTriggerSchema,
    "button.pressed": ButtonPressedTriggerSchema,
    "sp.resync": SpResyncTriggerSchema,
    "chat.playerMessages": PlayerMessagesTriggerSchema,
    "control.revoked": GrantRevokedTriggerSchema,
    "sp.layerActivity": LayerActivityTriggerSchema,
    "room.added": RoomAddedTriggerSchema,
    "room.removed": RoomRemovedTriggerSchema,
}

// Parse the common base fields first to avoid throwing 400 errors for unsupported trigger types.
// We use a loose object so fields aren't stripped before they can be checked by specific schemas.
// We dispatch manually instead of using `z.union` to provide more accurate error messages.
const TriggerSchema: z.ZodType<IncomingTrigger> = z
    .looseObject({
        ...baseFields,
        type: z.string(),
    })
    .superRefine((trigger, ctx) => {
        const schema = triggerSchemasByType[trigger.type as SupportedTriggerType]
        if (!schema) {
            return
        }

        const result = schema.safeParse(trigger)
        if (!result.success) {
            for (const issue of result.error.issues) {
                ctx.addIssue({ code: "custom", path: issue.path, message: issue.message })
            }
        }
    })

const HookRequestSchema: z.ZodType<HookRequest> = z.looseObject({
    trigger: TriggerSchema,
})

const RegisterWebhookPayloadSchema: z.ZodType<RegisterWebhookPayload> = z.object({
    url: z.url({ protocol: /^https?$/ }),
})

// One line of text, counted in characters as people see them.
function oneLine(maxChars: number) {
    return z
        .string()
        .refine((s) => [...s].length <= maxChars, { message: `at most ${maxChars} characters` })
        .refine((s) => !/\p{Cc}/u.test(s), { message: "must be a single line" })
}

const ReplyTargetSchema = z
    .looseObject({
        messageId: z.number().optional(),
        localId: localIdField,
        quoteStart: z.number().int().min(0).optional(),
        quoteLength: z.number().int().positive().optional(),
    })
    .superRefine((replyTo, ctx) => {
        // Choose either `messageId` or `localId`
        if (replyTo.messageId !== undefined && replyTo.localId !== undefined) {
            ctx.addIssue({
                code: "custom",
                path: ["messageId"],
                message: "give either messageId or localId, not both",
            })
        }
        if (replyTo.messageId === undefined && replyTo.localId === undefined) {
            ctx.addIssue({
                code: "custom",
                path: ["messageId"],
                message: "one of messageId or localId is required",
            })
        }
        if ((replyTo.quoteStart === undefined) !== (replyTo.quoteLength === undefined)) {
            ctx.addIssue({
                code: "custom",
                path: [replyTo.quoteStart === undefined ? "quoteStart" : "quoteLength"],
                message: "quoteStart and quoteLength must be given together",
            })
        }
    })

const PutMessageActionSchema = z.looseObject({
    // chat.addMessage is its old name.
    type: z.literal(["chat.putMessage", "chat.addMessage"]),
    text: z.string(),
    localId: localIdField,
    replyTo: ReplyTargetSchema.optional(),
    visibleTo: z
        .array(
            z
                .string()
                .regex(
                    RECIPIENT_KEY_PATTERN,
                    "a recipient key from a trigger (recipientKey), not a user ID",
                ),
        )
        .min(1)
        .max(MAX_LAYER_REFS)
        .optional(),
    visibleToPrivileged: z.boolean().optional(),
    buttons: z.lazy(() =>
        z.array(ChatButtonSchema).max(MAX_CHAT_BUTTONS).superRefine(checkUniqueIds).optional(),
    ),
})

// Unlike in chat, a drawing is identified by its local ID, so it is required and can't be 0.
const drawingLocalIdField = z.number().int().min(1)

const LayerPositionSchema = z
    .looseObject({
        at: z.enum(["top", "bottom", "overlay", "above", "below"]),
        layerId: z.number().int().min(0).optional(),
        layerLocalId: drawingLocalIdField.optional(),
    })
    .superRefine((position, ctx) => {
        const layers =
            (position.layerId !== undefined ? 1 : 0) + (position.layerLocalId !== undefined ? 1 : 0)
        if (position.at === "top" || position.at === "bottom" || position.at === "overlay") {
            if (layers > 0) {
                ctx.addIssue({
                    code: "custom",
                    path: ["at"],
                    message: `position at ${position.at} takes no layer`,
                })
            }
        } else if (layers !== 1) {
            ctx.addIssue({
                code: "custom",
                path: ["layerId"],
                message: `position ${position.at} takes exactly one of layerId or layerLocalId`,
            })
        }
    })

const PutLayerActionSchema = z
    .looseObject({
        type: z.literal("sp.putLayer"),
        localId: drawingLocalIdField,
        frameLocalIds: z.array(drawingLocalIdField).min(1).max(256),
        animationMode: z.enum(["sequential", "random", "roll", "manual"]).optional(),
        animationGroup: z.number().int().min(0).optional(),
        animationGroupLocalId: drawingLocalIdField.optional(),
        position: LayerPositionSchema.optional(),
        playhead: z.number().min(0).lt(1).optional(),
        drawRefs: z.array(z.string().min(1).max(64)).max(MAX_LAYER_REFS).nullish(),
        modRefs: z.array(z.string().min(1).max(64)).max(MAX_LAYER_REFS).nullish(),
        name: oneLine(MAX_LAYER_NAME).optional(),
    })
    .superRefine((action, ctx) => {
        if (action.animationGroup !== undefined && action.animationGroupLocalId !== undefined) {
            ctx.addIssue({
                code: "custom",
                path: ["animationGroup"],
                message: "animationGroup and animationGroupLocalId must not both be set",
            })
        }
    })

const RemoveLayerActionSchema = z.looseObject({
    type: z.literal("sp.removeLayer"),
    localId: drawingLocalIdField,
})

const PutObjectActionSchema = z
    .looseObject({
        type: z.literal("sp.putObject"),
        localId: drawingLocalIdField,
        frameId: z.number().int().min(0).optional(),
        frameLocalId: drawingLocalIdField.optional(),
        objectType: z.literal("line.floats"),
        rgba: z.number().int().min(0).max(0xffffffff),
        lineWidth: z.number().min(0).max(100),
        points: z
            .array(z.number())
            .min(2)
            .max(4000)
            .refine((points) => points.length % 2 === 0, {
                message: "points must hold [x, y] pairs",
            }),
    })
    .superRefine((action, ctx) => {
        if ((action.frameId === undefined) === (action.frameLocalId === undefined)) {
            ctx.addIssue({
                code: "custom",
                path: ["frameId"],
                message: "give exactly one of frameId or frameLocalId",
            })
        }
    })

const RemoveObjectActionSchema = z.looseObject({
    type: z.literal("sp.removeObject"),
    localId: drawingLocalIdField,
})

const SetPlayheadActionSchema = z
    .looseObject({
        type: z.literal("sp.setPlayhead"),
        layerLocalId: drawingLocalIdField.optional(),
        layerId: z.number().int().min(0).optional(),
        frameLocalId: drawingLocalIdField.optional(),
        playhead: z.number().min(0).lt(1).optional(),
    })
    .superRefine((action, ctx) => {
        if ((action.layerLocalId === undefined) === (action.layerId === undefined)) {
            ctx.addIssue({
                code: "custom",
                path: ["layerLocalId"],
                message: "give exactly one of layerLocalId or layerId",
            })
        }
        if ((action.frameLocalId === undefined) === (action.playhead === undefined)) {
            ctx.addIssue({
                code: "custom",
                path: ["frameLocalId"],
                message: "give exactly one of frameLocalId or playhead",
            })
        }
    })

// JSON of at most maxBytes, as the platform measures it: without spaces.
function jsonOfAtMost(maxBytes: number) {
    return z
        .json()
        .refine((value) => new TextEncoder().encode(JSON.stringify(value)).length <= maxBytes, {
            message: `at most ${maxBytes} bytes of JSON`,
        })
}

const GrantsSchema = z.array(z.enum(["view", "chat", "activity"])).optional()

const ShowToSchema = z
    .array(z.enum(["playing", "playingElsewhere", "notPlaying", "privileged"]))
    .min(1)
    .optional()

const MenuButtonSchema = z.looseObject({
    id: z.string().regex(/^[A-Za-z0-9._-]{1,32}$/, "1 to 32 letters, digits, '-', '_' or '.'"),
    label: oneLine(40).refine((s) => s.trim() !== "", { message: "must not be blank" }),
    desc: oneLine(100).optional(),
    payload: jsonOfAtMost(MAX_MENU_PAYLOAD_BYTES).optional(),
    grants: GrantsSchema,
    showTo: ShowToSchema,
})

function checkUniqueIds(buttons: { id: string }[], ctx: z.RefinementCtx): void {
    const seen = new Set<string>()
    buttons.forEach((button, i) => {
        if (seen.has(button.id)) {
            ctx.addIssue({
                code: "custom",
                path: [i, "id"],
                message: `button ${button.id} is given twice`,
            })
        }
        seen.add(button.id)
    })
}

const GrantIdsSchema = z.array(z.string().min(1)).min(1).max(MAX_BOT_GRANTS)

const SetViewActionSchema = z.looseObject({
    type: z.literal("sp.setView"),
    grants: GrantIdsSchema,
    layerLocalId: z.number().int().min(1),
    frameLocalId: z.number().int().min(1).optional(),
})

const NotifyActivityActionSchema = z.looseObject({
    type: z.literal("sp.notifyActivity"),
    grants: GrantIdsSchema,
    layerLocalId: z.number().int().min(1),
})

const ReleaseGrantsActionSchema = z
    .looseObject({
        type: z.literal("bot.releaseGrants"),
        grants: GrantIdsSchema.optional(),
        all: z.literal(true).optional(),
    })
    .refine((action) => (action.all === undefined) !== (action.grants === undefined), {
        message: "give either grants or all",
    })

const ChatButtonSchema = z.looseObject({
    grants: GrantsSchema,
    showTo: ShowToSchema,
    id: MenuButtonSchema.shape.id,
    label: MenuButtonSchema.shape.label,
    payload: MenuButtonSchema.shape.payload,
    visibleToPrivileged: z.boolean().optional(),
})

const SetButtonsActionSchema = z.looseObject({
    type: z.literal("chat.setButtons"),
    localId: z.number().int().min(1),
    buttons: z.array(ChatButtonSchema).max(MAX_CHAT_BUTTONS).superRefine(checkUniqueIds),
})

const ChatCommandSchema = z
    .looseObject({
        id: MenuButtonSchema.shape.id,
        label: MenuButtonSchema.shape.label,
        desc: MenuButtonSchema.shape.desc,
        text: z
            .string()
            .max(MAX_CHAT_COMMAND_TEXT)
            .refine((s) => s.trim() !== "", { message: "must not be blank" })
            .optional(),
        payload: MenuButtonSchema.shape.payload,
        visibleToPrivileged: z.boolean().optional(),
        grants: GrantsSchema,
        showTo: ShowToSchema,
    })
    .superRefine((command, ctx) => {
        if (command.text !== undefined && command.grants?.length) {
            ctx.addIssue({
                code: "custom",
                path: ["grants"],
                message: "a command with text goes into the input, so it grants nothing",
            })
        }
        if (command.text !== undefined && command.payload !== undefined) {
            ctx.addIssue({
                code: "custom",
                path: ["payload"],
                message: "a command with text goes into the input, so it has no payload",
            })
        }
    })

const SetCommandsActionSchema = z.looseObject({
    type: z.literal("chat.setCommands"),
    commands: z.array(ChatCommandSchema).max(MAX_CHAT_COMMANDS).superRefine(checkUniqueIds),
})

const MenuHotspotSchema = z
    .looseObject({
        x: z.number().min(0),
        y: z.number().min(0),
        width: z.number().min(MIN_HOTSPOT_SIZE),
        height: z.number().min(MIN_HOTSPOT_SIZE),
    })
    .refine((h) => h.x + h.width <= CANVAS_WIDTH && h.y + h.height <= CANVAS_HEIGHT, {
        message: `must be on the canvas (${CANVAS_WIDTH}×${CANVAS_HEIGHT})`,
    })

const SetMenuActionSchema = z
    .looseObject({
        type: z.literal("sp.setMenu"),
        buttons: z.array(MenuButtonSchema).max(MAX_MENU_BUTTONS).superRefine(checkUniqueIds),
        hotspot: MenuHotspotSchema.optional(),
    })
    .refine((menu) => !menu.hotspot || menu.buttons.length > 0, {
        path: ["hotspot"],
        message: "needs a menu with buttons to open",
    })

const SetMemoryActionSchema = z.looseObject({
    type: z.literal("sp.setMemory"),
    memory: jsonOfAtMost(MAX_MEMORY_BYTES),
    rev: z.number().int().min(0).optional(),
})

const CheckSessionActionSchema = z.looseObject({
    type: z.literal("sp.checkSession"),
    session: z.number().int().positive(),
})

const ClearActionSchema = z.looseObject({
    type: z.literal("sp.clear"),
    session: z.number().int().positive(),
})

const ActionSchema: z.ZodType<Action> = z.discriminatedUnion("type", [
    PutMessageActionSchema,
    SetButtonsActionSchema,
    SetCommandsActionSchema,
    CheckSessionActionSchema,
    ClearActionSchema,
    SetViewActionSchema,
    NotifyActivityActionSchema,
    ReleaseGrantsActionSchema,
    PutLayerActionSchema,
    RemoveLayerActionSchema,
    PutObjectActionSchema,
    RemoveObjectActionSchema,
    SetPlayheadActionSchema,
    SetMenuActionSchema,
    SetMemoryActionSchema,
])

// A frame local ID belongs to a single layer of the bot. Within a request, giving it to another layer is caught
// here; against the layers of earlier requests, only the server can tell, and it skips such an action.
function checkFrameOwners(actions: Action[], ctx: z.RefinementCtx): void {
    const owners = new Map<number, number>()
    const free = (layerLocalId: number) => {
        for (const [frameLocalId, owner] of owners) {
            if (owner === layerLocalId) {
                owners.delete(frameLocalId)
            }
        }
    }
    actions.forEach((action, i) => {
        if (action.type === "sp.removeLayer") {
            free(action.localId)
        }
        if (action.type !== "sp.putLayer") {
            return
        }
        const clash = action.frameLocalIds.find((frameLocalId) => {
            const owner = owners.get(frameLocalId)
            return owner !== undefined && owner !== action.localId
        })
        if (clash !== undefined) {
            ctx.addIssue({
                code: "custom",
                path: [i, "frameLocalIds"],
                message: `frame ${clash} belongs to layer ${owners.get(clash)}: a frame local ID can't be in two layers`,
            })
            return
        }
        free(action.localId)
        for (const frameLocalId of action.frameLocalIds) {
            owners.set(frameLocalId, action.localId)
        }
    })
}

// A drawing is applied all at once, so a check anywhere but first would only let the actions before it through.
function checkSessionFirst(actions: Action[], ctx: z.RefinementCtx): void {
    const drawing = actions
        .map((action, i) => ({ action, i }))
        // sp.clear, sp.setView and sp.notifyActivity are not part of the drawing.
        .filter(
            ({ action }) =>
                action.type.startsWith("sp.") &&
                action.type !== "sp.clear" &&
                action.type !== "sp.setView" &&
                action.type !== "sp.notifyActivity",
        )
    for (const { action, i } of drawing.slice(1)) {
        if (action.type === "sp.checkSession") {
            ctx.addIssue({
                code: "custom",
                path: [i, "type"],
                message: "sp.checkSession must come before the other sp.* actions",
            })
        }
    }
}

const HookResponseSchema: z.ZodType<HookResponse> = z.looseObject({
    actions: z
        .array(ActionSchema)
        .max(MAX_ACTIONS)
        .superRefine(checkFrameOwners)
        .superRefine(checkSessionFirst),
})

/**
 * An error encountered while validating a request to your service, or a request or response to the scribble.pub API.
 */
export type ValidationError = {
    /** Dot-separated path to the erroring field, e.g. "trigger.timestamp". */
    path: string
    message: string
}

function toValidationErrors(issues: z.core.$ZodIssue[]): ValidationError[] {
    return issues.map((issue) => ({
        path: issue.path.join("."),
        message: issue.message,
    }))
}

/**
 * Validates an incoming webhook body against {@link HookRequest}.
 */
export function parseHookRequest(
    data: unknown,
): { success: true; data: HookRequest } | { success: false; errors: ValidationError[] } {
    const result = HookRequestSchema.safeParse(data)
    return result.success
        ? { success: true, data: result.data }
        : { success: false, errors: toValidationErrors(result.error.issues) }
}

/**
 * Validates a webhook URL before it is sent to the platform, so an obviously bad value fails locally.
 */
export function parseRegisterWebhookPayload(
    data: unknown,
): { success: true; data: RegisterWebhookPayload } | { success: false; errors: ValidationError[] } {
    const result = RegisterWebhookPayloadSchema.safeParse(data)
    return result.success
        ? { success: true, data: result.data }
        : { success: false, errors: toValidationErrors(result.error.issues) }
}

const PrivacyPolicyPayloadSchema: z.ZodType<PrivacyPolicyPayload> = z.object({
    url: z.union([z.literal(""), z.url({ protocol: /^https$/ })]),
    aiProvider: oneLine(60).optional(),
    ownModel: z.boolean().optional(),
    trainsOnMessages: z.boolean().optional(),
    trainsOnDrawings: z.boolean().optional(),
})

/**
 * Validates a privacy policy URL before it is sent to the platform.
 */
export function parsePrivacyPolicyPayload(
    data: unknown,
): { success: true; data: PrivacyPolicyPayload } | { success: false; errors: ValidationError[] } {
    const result = PrivacyPolicyPayloadSchema.safeParse(data)
    return result.success
        ? { success: true, data: result.data }
        : { success: false, errors: toValidationErrors(result.error.issues) }
}

const AreaSchema = z
    .object({
        x: z
            .number()
            .int()
            .min(0)
            .max(AREA_GRID_SIZE - 1),
        y: z
            .number()
            .int()
            .min(0)
            .max(AREA_GRID_SIZE - 1),
        w: z.number().int().min(1).max(AREA_GRID_SIZE),
        h: z.number().int().min(1).max(AREA_GRID_SIZE),
    })
    .superRefine((area, ctx) => {
        if (area.x + area.w > AREA_GRID_SIZE) {
            ctx.addIssue({
                code: "custom",
                path: ["w"],
                message: `x + w must not exceed ${AREA_GRID_SIZE}`,
            })
        }
        if (area.y + area.h > AREA_GRID_SIZE) {
            ctx.addIssue({
                code: "custom",
                path: ["h"],
                message: `y + h must not exceed ${AREA_GRID_SIZE}`,
            })
        }
    })

const ClaimAreaPayloadSchema: z.ZodType<ClaimAreaPayload> = z.object({
    areas: z.array(AreaSchema).min(1).max(MAX_AREA_PREFERENCES),
    session: z.number().int().min(0).optional(),
    ttlSeconds: z
        .number()
        .int()
        .min(MIN_AREA_CLAIM_TTL_SECONDS)
        .max(MAX_AREA_CLAIM_TTL_SECONDS)
        .optional(),
})

/**
 * Validates a claim-area request before it is sent to the platform.
 */
export function parseClaimAreaPayload(
    data: unknown,
): { success: true; data: ClaimAreaPayload } | { success: false; errors: ValidationError[] } {
    const result = ClaimAreaPayloadSchema.safeParse(data)
    return result.success
        ? { success: true, data: result.data }
        : { success: false, errors: toValidationErrors(result.error.issues) }
}

/**
 * Validates the actions a bot handler returns against {@link HookResponse}.
 */
export function parseHookResponse(
    actions: unknown,
): { success: true; data: HookResponse } | { success: false; errors: ValidationError[] } {
    const result = HookResponseSchema.safeParse({ actions })
    if (!result.success) {
        return { success: false, errors: toValidationErrors(result.error.issues) }
    }
    const bytes = new TextEncoder().encode(JSON.stringify(result.data)).length
    if (bytes > MAX_PAYLOAD_BYTES) {
        const message = `the actions take ${bytes} bytes of JSON, more than ${MAX_PAYLOAD_BYTES}`
        return { success: false, errors: [{ path: "actions", message }] }
    }
    return { success: true, data: result.data }
}

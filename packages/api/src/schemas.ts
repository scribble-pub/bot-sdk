/**
 * The trigger types this package version supports.
 */
export const SUPPORTED_TRIGGER_TYPES = [
    "chat.addressed",
    "button.pressed",
    "sp.resync",
    "chat.playerMessages",
    "control.revoked",
    "sp.layerActivity",
    "room.added",
    "room.removed",
] as const

/**
 * The largest value a local message ID can contain.
 *
 * Local IDs are capped at 2^53-1 (9007199254740991) for JavaScript compatibility.
 * Any higher value (e.g., coming from other languages) is rejected.
 */
export const MAX_LOCAL_ID = Number.MAX_SAFE_INTEGER

/**
 * The most actions a single request or hook response can contain.
 */
export const MAX_ACTIONS = 5000

/**
 * The largest size of a single request or hook response, in bytes of JSON.
 */
export const MAX_PAYLOAD_BYTES = 4 * 1024 * 1024

/**
 * The most buttons in a bot's menu ({@link SetMenuAction}).
 */
export const MAX_MENU_BUTTONS = 20

/**
 * The least width and height of {@link SetMenuAction.hotspot}, in canvas units.
 */
export const MIN_HOTSPOT_SIZE = 10

/**
 * The largest {@link MenuButton.payload}, in bytes of JSON.
 */
export const MAX_MENU_PAYLOAD_BYTES = 1024

/**
 * The largest {@link SetMemoryAction.memory}, in bytes of JSON.
 */
export const MAX_MEMORY_BYTES = 8 * 1024

/**
 * The most user IDs in a layer's {@link PutLayerPayload.drawRefs} or {@link PutLayerPayload.modRefs}.
 */
export const MAX_LAYER_REFS = 64

/**
 * The longest custom {@link PutLayerPayload.name}, in characters.
 */
export const MAX_LAYER_NAME = 40

/**
 * How long a {@link ChatTriggerBase.recipientKey} stays valid, in seconds.
 */
export const RECIPIENT_KEY_TTL_SECONDS = 8 * 60 * 60

/**
 * The most buttons a chat message of your bot can have ({@link ChatButton}).
 */
export const MAX_CHAT_BUTTONS = 15

/**
 * The maximum number of grants ({@link Grant}) your bot can hold in a room at once. One shared by several devices of a
 * user counts once.
 */
export const MAX_BOT_GRANTS = 100

/**
 * How long a session's grants remain active after the last button press that granted one, in seconds.
 */
export const BOT_GRANT_TTL_SECONDS = 8 * 60 * 60

/**
 * The most chat commands your bot can offer in a room ({@link SetCommandsAction}).
 */
export const MAX_CHAT_COMMANDS = 20

/**
 * The longest {@link ChatCommand.text}, in characters.
 */
export const MAX_CHAT_COMMAND_TEXT = 500

/**
 * Width and height of the logical canvas area grid (12×12 divides cleanly into halves, thirds,
 * quarters, and a half-size center).
 */
export const AREA_GRID_SIZE = 12

/**
 * The most candidate areas a single {@link ClaimAreaPayload} can list.
 */
export const MAX_AREA_PREFERENCES = 64

/**
 * Default lifetime of an area claim in seconds (30 minutes).
 */
export const DEFAULT_AREA_CLAIM_TTL_SECONDS = 30 * 60

/**
 * Shortest allowed {@link ClaimAreaPayload.ttlSeconds} (1 second).
 */
export const MIN_AREA_CLAIM_TTL_SECONDS = 1

/**
 * Longest allowed {@link ClaimAreaPayload.ttlSeconds} (8 hours).
 */
export const MAX_AREA_CLAIM_TTL_SECONDS = 8 * 60 * 60

/**
 * The ID of the default foreground layer, `fg` in the UI. Every drawing session starts with it.
 *
 * People can't change or remove the default layers, so both their IDs are fixed. The IDs of their single frames are
 * also fixed: draw on the foreground layer with `frameId: FOREGROUND_FRAME_ID`.
 */
export const FOREGROUND_LAYER_ID = 0

/**
 * The ID of the default background layer, `bg` in the UI, which lies right under {@link FOREGROUND_LAYER_ID}
 * in a new session.
 */
export const BACKGROUND_LAYER_ID = 1

/**
 * The ID of the only frame of {@link FOREGROUND_LAYER_ID}.
 */
export const FOREGROUND_FRAME_ID = 0

/**
 * The ID of the only frame of {@link BACKGROUND_LAYER_ID}.
 */
export const BACKGROUND_FRAME_ID = 1

/**
 * How a layer plays its frames (https://scribble.pub/docs/animations#animation-modes):
 *
 * - `sequential`: in order, in a loop.
 * - `random`: in a random order, different for every viewer.
 * - `roll`: the frame selected by the room's last dice roll ({@link ScratchpadRollMessage}), the same for everyone.
 * - `manual`: the frame your bot shows with {@link SetPlayheadAction}, the same for everyone. Each `manual` layer
 *   has its own current playhead.
 *
 * Expect more modes in the future.
 */
export type AnimationMode = "sequential" | "random" | "roll" | "manual"

export type SupportedTriggerType = (typeof SUPPORTED_TRIGGER_TYPES)[number]

/**
 * A base for events that caused a webhook to fire.
 */
export type TriggerBase = {
    /**
     * The type of trigger that caused this hook to fire.
     */
    type: string

    /**
     * The room where the event occurred.
     */
    room: string

    /**
     * The timestamp of the event, which triggered the hook, in seconds since the Unix epoch.
     */
    timestamp: number

    /**
     * The base API URL for this room's host instance (e.g., "https://eu.scribble.pub").
     * Use it for a faster way to reach the target room, avoiding intermediate redirects.
     */
    directUrl: string
}

/**
 * Any JSON value. Use something like JsonNode in other languages.
 */
export type Json = string | number | boolean | null | Json[] | { [key: string]: Json }

/**
 * A room permission held by your bot, reported in {@link TriggerContext.permissions}.
 *
 * - `room.read`: access to the room.
 * - `chat.write`: post chat messages, buttons, and chat commands.
 * - `sp.draw`: draw on the canvas, manage layers, areas, and views.
 * - `sp.fill`: draw filled or wide lines.
 * - `sp.clear`: clear the canvas.
 * - `sp.overlay`: create overlay layers kept above all others.
 * - `sp.see`: read what others drew on the current canvas (state and preview).
 *
 * Expect more permission names in the future.
 */
export type BotPermission =
    | "room.read"
    | "chat.write"
    | "sp.draw"
    | "sp.fill"
    | "sp.clear"
    | "sp.overlay"
    | "sp.see"
    | (string & {})

/**
 * What every trigger from a room tells your bot about the canvas, so your bot needs no storage of its own.
 *
 * Answers use optimistic concurrency, so answer as if your bot were the only one acting: an answer that writes
 * {@link SetMemoryAction memory} applies only if the memory is still {@link spMemory}, on the same canvas. Otherwise,
 * none of the answer is applied, chat messages included, and your bot gets the trigger again with the memory as it
 * is now, up to 3 attempts. Answers that don't write the memory are applied as they are.
 */
export type TriggerContext = {
    /**
     * The current canvas session: a clear or a gallery restore starts a new one.
     */
    spSession: number

    /**
     * What your bot remembers about this canvas ({@link SetMemoryAction}). A clear drops it and a gallery restore
     * brings back what there were before clearing. Absent on a fresh or cleared canvas.
     */
    spMemory?: Json | undefined

    /**
     * The bot-facing permissions your bot currently holds in the room, sorted alphabetically.
     */
    permissions: BotPermission[]

    /**
     * The same for every attempt of a trigger.
     *
     * When deduplicating webhook deliveries in your own storage, pair this with {@link attempt}
     * (e.g. `${triggerId}:${attempt}`) — deduplicating on `triggerId` alone will drop optimistic-concurrency retries.
     */
    triggerId: string

    /**
     * 1 for the first attempt; increments on optimistic-concurrency retries when an answer writing
     * {@link SetMemoryAction memory} conflicted with a concurrent update.
     */
    attempt: number
}

/**
 * A base for all chat events that trigger a webhook.
 */
export type ChatTriggerBase = TriggerBase &
    TriggerContext & {
        /**
         * The username of the user who triggered the hook.
         */
        username: string

        /**
         * The ID of the user who triggered the hook.
         *
         * Unlike {@link ChatTriggerBase.username}, which its owner can change, this one is stable.
         * Always key your per-user storage on this ID, not the username.
         *
         * The first letter indicates the author type: `u` (registered user), `g` (guest), or `b` (bot).
         * Treat the ID as a single string, and expect new prefix letters in the future.
         *
         * A guest's identity is tied to their browser session. If their session expires, or they clear
         * their cookies, they will return under a new guest ID.
         *
         * It is 10 characters long today, but this is not part of the contract. Ensure your storage
         * can accommodate longer IDs. Always compare the whole string case-sensitively.
         */
        userId: string

        /**
         * Lets your bot restrict a message's visibility to this user ({@link PutMessagePayload.visibleTo}). It is valid
         * for 8 hours ({@link RECIPIENT_KEY_TTL_SECONDS}) in this room. Every trigger contains a fresh token.
         *
         * Treat it as an opaque string. It is not an ID: compare users by {@link userId}.
         */
        recipientKey: string

        /**
         * `true` when the user has the "Bots: privileged user" permission in the room, evaluated when the trigger is
         * sent; absent otherwise. Room owners have it, and others can be granted it.
         *
         * The platform gives it no meaning of its own: your bot decides what privileged users may do, such as
         * changing bot's settings.
         */
        privileged?: boolean | undefined

        /**
         * The room-global unique ID of the chat message that triggered the hook.
         *
         * Use it to reply to this message ({@link OutboundReplyTarget.messageId}) and to record the message
         * in your own storage — it is stable and unique. If you deduplicate hook deliveries, key on
         * `(${triggerId}, ${attempt})` rather than `messageId` alone, because optimistic-concurrency retries
         * redeliver the same message with a higher {@link TriggerContext.attempt}.
         *
         * IDs rise monotonically, so sorting by it gives chronological order. They come from the chat's global event
         * counter, shared with other events (such as message editing), so expect gaps: consecutive messages rarely
         * have consecutive IDs.
         */
        messageId: number

        /**
         * The text that triggered the hook.
         *
         * When the message opens with your bot's tag, the tag is part of the text — the platform does not strip it.
         */
        text: string
    }

/**
 * The message a chat message is a reply to, delivered only while that message is still live.
 *
 * A parent message that was deleted, hidden, or expired is not described here at all: the reply then
 * arrives with {@link ChatAddressedTrigger.replyToMessageId} alone. So whenever this object is
 * present, everything it knows about the parent is present with it, and the optional fields below
 * are optional for their own reasons rather than because the parent message is missing data.
 *
 * Quote offsets are **rune (Unicode code point) indices** into {@link RepliedMessage.text}.
 * JavaScript strings are indexed in UTF-16 code units instead, which differ for anything above
 * U+FFFF (most emoji), so convert with {@link toRuneOffset}/{@link sliceRunes} rather than
 * `slice`/`indexOf` — see {@link quoteRange}.
 */
export type RepliedMessage = {
    /**
     * The room-global ID of the replied-to message. The same field as {@link ChatTriggerBase.messageId}.
     *
     * Repeats {@link ChatAddressedTrigger.replyToMessageId} so this object identifies its own
     * message wherever you pass or store it.
     */
    messageId: number

    /**
     * The value your bot passed as {@link PutMessagePayload.localId} when it posted this message.
     *
     * Present only when the replied-to message is your bot's own and contains a local ID,
     * which makes it the key to look the message up in your own storage.
     */
    localId?: number | undefined

    /**
     * The username of the author of the replied-to message.
     */
    username: string

    /**
     * The ID of the author of the replied-to message. The same field as
     * {@link ChatTriggerBase.userId}.
     */
    userId: string

    /**
     * The full text of the replied-to message.
     */
    text: string

    /**
     * The rune offset in {@link RepliedMessage.text} where the quoted fragment starts.
     *
     * Present together with {@link RepliedMessage.quoteText} when the reply quotes a fragment
     * rather than refers to the whole message.
     */
    quoteStart?: number | undefined

    /**
     * The quoted fragment, as it read when the reply was posted.
     *
     * The platform stores it with the reply, so it stays stable even if the replied-to message
     * changes later. That also means it may no longer appear at `quoteStart`, or in `text` at all.
     */
    quoteText?: string | undefined
}

/**
 * A chat message addressed to your bot: it opens with the bot's tag (e.g., "@HelloBot"), replies to
 * one of the bot's own messages, or both.
 *
 * - **Replied to.** {@link ChatAddressedTrigger.replyToMessageId} is present. This could be a reply
 *   to your bot's own message, or a reply to somebody else where the user also addressed your bot.
 * - **Tagged.** The tag opens {@link ChatTriggerBase.text}. Match it against your bot's own username.
 *
 * Only an opening tag addresses a bot; naming one mid-sentence is ordinary text. A reply addresses
 * only when the message opens with no bot tag, so a reply to your own message that opens with
 * another bot's tag reaches that bot alone and never arrives here.
 *
 * Messages posted by bots emit no hooks: another bot cannot address yours, and yours never addresses itself.
 * Bot-to-bot messages may become possible later as an explicit opt-in; self-triggering will not.
 */
export type ChatAddressedTrigger = ChatTriggerBase & {
    type: "chat.addressed"

    /**
     * The room-global ID of the message this one replies to.
     *
     * Present whenever the message is a reply, whatever became of its target — this is the one part
     * of a reply that always survives. Use it to reply into the same thread, and see
     * {@link ChatAddressedTrigger.replyTo} for the target itself.
     *
     * Absent when the message is not a reply.
     */
    replyToMessageId?: number | undefined

    /**
     * Set when the message replies to someone's message that is left out, because its author hasn't agreed to your
     * AI bot.
     */
    replyWithheld?: boolean | undefined

    /**
     * The message this one replies to, while that message is still live.
     *
     * Present whether the reply targets one of your bot's messages or somebody else's — a user
     * replying to a third party while addressing your bot ("@HelloBot what do you think about it?")
     * delivers that third party's message here.
     *
     * Absent when the message is not a reply, and equally when its target has been deleted, hidden,
     * or expired: {@link ChatAddressedTrigger.replyToMessageId} then arrives on its own. Its
     * presence therefore tells you the target is still readable, not merely that this is a reply.
     */
    replyTo?: RepliedMessage | undefined
}

/**
 * Someone clicked a button of your bot: one of its menu ({@link SetMenuAction}), one on its chat message
 * ({@link ChatButton}), or one of its chat commands ({@link ChatCommand}). {@link ButtonPressedTrigger.source} tells
 * which.
 *
 * A menu button sends back the {@link MenuButton.payload} it had when the person saw it, even if your bot has
 * replaced the button since then. Compare it with {@link TriggerContext.spMemory} to tell what the press means now,
 * e.g. ignore an "End turn" whose payload names a turn that is over.
 */
export type ButtonPressedTrigger = TriggerBase &
    TriggerContext & {
        type: "button.pressed"

        /**
         * The username of the user who pressed the button.
         */
        username: string

        /**
         * The ID of the user who pressed the button. The same as {@link ChatTriggerBase.userId}.
         */
        userId: string

        /**
         * Lets your bot restrict a message's visibility to the user who pressed the button. The same as
         * {@link ChatTriggerBase.recipientKey}.
         */
        recipientKey: string

        /**
         * Whether the user who pressed the button is privileged. The same as {@link ChatTriggerBase.privileged}.
         */
        privileged?: boolean | undefined

        /**
         * The {@link MenuButton.id}, {@link ChatButton.id} or {@link ChatCommand.id} of the button.
         */
        buttonId: string

        /**
         * The payload of the button: a menu button's as the person saw it, a chat button's or a chat command's as it is
         * now. Absent if it had none.
         */
        payload?: Json | undefined

        /**
         * Where the button was.
         */
        source: ButtonSource

        /**
         * The grants currently held by your bot for the presser's browser session after this press.
         *
         * Omitted if the button did not request any grants, or if your bot already holds grants from
         * {@link MAX_BOT_GRANTS} grants in the room (which you can use to tell the user that the game is full).
         */
        granted?: Grant | undefined
    }

/**
 * A permission that a user can grant your bot for their browser session in the current room by pressing a button.
 * The UI shows requested grants before the user presses the button.
 *
 * - `view`: allows your bot to switch the layer and frame the user draws on ({@link SetViewAction}).
 * - `chat`: forwards the user's public chat messages to your bot ({@link PlayerMessagesTrigger}).
 * - `activity`: allows your bot to ask to be told when the user works on one of your bot's layers
 *   ({@link NotifyActivityAction}).
 */
export type BotGrant = "view" | "chat" | "activity"

/**
 * Whom a button or chat command is for, by whether they play with your bot, i.e. have granted it something
 * ({@link BotGrant}) in the room:
 *
 * - `playing`: this browser session has.
 * - `playingElsewhere`: it hasn't, but another session of the same user has, e.g. on their phone. Guests have a
 *   different user ID on each device, so they are `notPlaying` there.
 * - `notPlaying`: neither.
 * - `privileged`: privileged users ({@link ChatTriggerBase.privileged}), whether they play or not.
 *
 * Several mean any of them. Clients hide the button from everyone else, keeping up as people join and leave, and the
 * server ignores their presses, so you don't have to check. It doesn't hide secrets: except for `privileged`, clients
 * receive the button either way.
 */
export type ShowTo = "playing" | "playingElsewhere" | "notPlaying" | "privileged"

/**
 * The permissions granted to your bot by a single browser session in a room.
 *
 * Grants are not tied to the canvas, so they survive canvas clears and restores. A grant lasts for
 * {@link BOT_GRANT_TTL_SECONDS} after the last button press that granted a permission, or until the user revokes it or
 * your bot releases it ({@link ReleaseGrantsAction}).
 *
 * A user connected on two devices can have two separate grants: identify users by `userId`, not `grantId`.
 *
 * The user can also share the grant with another of their devices, with "Play here" in the client. It stays one grant,
 * with the same ID and expiry, so your bot isn't told and doesn't need to do anything: messages and activity come from
 * any of the devices, {@link SetViewAction} moves the view on all of them, and the grant ends on all of them at once.
 */
export type Grant = {
    /**
     * An opaque identifier for the grant. Subsequent button presses from the same session keep the same ID, and the
     * user's devices that share the grant have the same one.
     */
    grantId: string

    grants: BotGrant[]
}

/**
 * A batch of public chat messages sent by users who granted your bot `chat`, ordered oldest first. Messages from bots
 * are not included.
 *
 * Messages that mention or reply to your bot are included here as well as delivered via {@link ChatAddressedTrigger}
 * with the same `messageId`. When message order matters (such as judging guesses), process them here, since a
 * `chat.addressed` trigger can arrive ahead of an earlier queued message.
 *
 * At most one `chat.playerMessages` trigger is in flight per room at a time; messages sent in the meantime are batched
 * into the next trigger. If your bot cannot keep up, the oldest queued messages are dropped.
 */
export type PlayerMessagesTrigger = TriggerBase &
    TriggerContext & {
        type: "chat.playerMessages"

        messages: PlayerMessage[]
    }

export type PlayerMessage = {
    /**
     * The room-global ID of the message (for example, to use when replying to it).
     */
    messageId: number

    /**
     * When the server accepted the message, in seconds since the Unix epoch.
     *
     * When ordering between messages matters (such as deciding who guessed first), compare {@link messageId} values
     * rather than timestamps, since `messageId` reflects the canonical order accepted by the server.
     */
    timestamp: number

    /**
     * When the user's server instance received the message, in milliseconds since the Unix epoch.
     *
     * This is closer to when the user sent the message than {@link timestamp} (which includes forwarding delay to the
     * main instance), but because clocks can differ across instances, its order may disagree with {@link messageId}.
     * Omitted if unknown.
     */
    arrivedAt?: number | undefined

    text: string
    username: string

    /**
     * Same as {@link ChatTriggerBase.userId}.
     */
    userId: string

    /**
     * Same as {@link ChatTriggerBase.recipientKey}.
     */
    recipientKey: string

    /**
     * Same as {@link ChatTriggerBase.privileged}.
     */
    privileged?: boolean | undefined
}

/**
 * Sent when a grant ends without your bot releasing it, so your bot can discard it.
 */
export type GrantRevokedTrigger = TriggerBase &
    TriggerContext & {
        type: "control.revoked"

        grantId: string
        userId: string

        /**
         * Why the grant ended: `"revoked"` if the user revoked it, or `"expired"` if it timed out.
         */
        reason: "revoked" | "expired" | (string & {})
    }

/**
 * Sent when a user works on one of your bot's layers after your bot asked to be told ({@link NotifyActivityAction}), e.g.
 * to tell a drawer who is thinking from one who is away.
 *
 * Only the first change is reported: ask again to be told of the next one.
 */
export type LayerActivityTrigger = TriggerBase &
    TriggerContext & {
        type: "sp.layerActivity"

        layerLocalId: number
        grantId: string
        userId: string
    }

/**
 * Asks for one {@link LayerActivityTrigger} per grant, when its user next works on your bot's layer: draws there,
 * changes frame program or animation settings.
 *
 * Drawing, erasing, undoing, redoing, moving lines onto or off the layer, and adding, repeating, removing or reordering
 * its frames count. Selecting the layer, browsing its frames, playback, dice rolls, rejected edits, and anything a bot
 * does don't count.
 *
 * Unknown, expired, or non-`activity` grants are skipped, as is a nonexistent layer. Asking again while a request is
 * pending changes nothing. A request ends when it's answered, the grant ends, the layer is removed, or the canvas is
 * replaced or reloaded: ask again after {@link SpResyncTrigger}. This action is applied after the request's drawing
 * actions (so the layer may be created in the same request), and is skipped if a {@link CheckSessionAction} cancels the
 * drawing.
 */
export type NotifyActivityAction = {
    type: "sp.notifyActivity"

    /**
     * The {@link Grant.grantId} values to target (between 1 and {@link MAX_BOT_GRANTS}).
     */
    grants: string[]

    layerLocalId: number
}

/**
 * Switches users who granted your bot `view` to one of your bot's layers (for example, a layer restricted to the
 * current drawer in a game).
 *
 * If a user is mid-stroke, the stroke finishes before the view changes. Unknown, expired, or non-`view` grants are
 * skipped, as are nonexistent layers or frames. This action is applied after the request's drawing actions (so the
 * target layer may be created in the same request), requires drawing permission, and is skipped if a
 * {@link CheckSessionAction} cancels the drawing.
 *
 * The target view is remembered across reconnects and re-applied whenever the session reconnects, until you move it
 * elsewhere, the grant ends, or the canvas is cleared or restored. Be sure to move users back once they no longer need
 * to draw on that layer.
 */
export type SetViewAction = {
    type: "sp.setView"

    /**
     * The {@link Grant.grantId} values to target (between 1 and {@link MAX_BOT_GRANTS}).
     */
    grants: string[]

    layerLocalId: number

    /**
     * The frame within the layer to switch to. If omitted, the layer's currently displayed frame is used.
     */
    frameLocalId?: number | undefined
}

/**
 * Releases grants held by your bot (for example, when a game ends) so it stops receiving those users' messages and
 * controlling their view. Specify either `grants` or `all`.
 */
export type ReleaseGrantsAction = {
    type: "bot.releaseGrants"

    grants?: string[] | undefined
    all?: true | undefined
}

/**
 * Where a pressed button was: exactly one of the fields is set.
 */
export type ButtonSource = {
    /**
     * In your bot's menu on its entry among the people ({@link SetMenuAction}).
     */
    participantMenu?: Record<string, never> | undefined

    /**
     * On your bot's chat message.
     */
    chatMsg?:
        | {
              /**
               * The room-wide ID of the message.
               */
              messageId: number

              /**
               * The {@link PutMessagePayload.localId} your bot gave the message, if any.
               */
              localId?: number | undefined
          }
        | undefined

    /**
     * Among your bot's chat commands ({@link SetCommandsAction}).
     */
    chatCommands?: Record<string, never> | undefined
}

/**
 * Time to resync: the canvas was replaced by another one, and your bot had a menu or a memory on either of them, or has
 * chat commands ({@link SetCommandsAction}). Forget what you assumed about it; the context is the new canvas: set your
 * menu ({@link SetMenuAction}) from its {@link TriggerContext.spMemory}, and your chat commands, whatever the
 * {@link reason} is.
 *
 * Menus and memories belong to the canvas: a clear drops them, a drawing restored from the gallery brings back the
 * ones it was saved with, and a restart can roll them back to the last backup, up to a few minutes old. Chat commands
 * belong to the chat, but a restart can roll them back too, to a list an older version of your bot sent. Handling the
 * clear, which is common, handles the other two, which are rare and hard to test.
 */
export type SpResyncTrigger = TriggerBase &
    TriggerContext & {
        type: "sp.resync"

        /**
         * What replaced the canvas: `cleared` (an empty one), `restored` (a drawing from the gallery), or `restarted`
         * (the canvas's own backup, after a server restart).
         */
        reason: "cleared" | "restored" | "restarted" | (string & {})

        /**
         * The grants your bot currently holds in the room, since grants survive canvas clears and restores. Omitted if
         * your bot holds none.
         */
        grants?: (Grant & { userId: string })[] | undefined
    }

/**
 * Sent when your bot gains access to a room (`room.read`).
 *
 * Use it to register initial chat commands ({@link SetCommandsAction}) or a menu ({@link SetMenuAction}),
 * checking {@link TriggerContext.permissions} for what the bot is allowed to do in the room.
 */
export type RoomAddedTrigger = TriggerBase &
    TriggerContext & {
        type: "room.added"
    }

/**
 * Sent when your bot loses access to a room (`room.read`).
 *
 * Use it to clean up any timers, games, or external state for the room. Any actions returned in response
 * are ignored, since the bot no longer has access to the room.
 */
export type RoomRemovedTrigger = TriggerBase & {
    type: "room.removed"

    /**
     * Always empty (`[]`), since the bot no longer has access to the room.
     */
    permissions: BotPermission[]

    /**
     * Same as {@link TriggerContext.triggerId}.
     */
    triggerId: string

    /**
     * Always `1`.
     */
    attempt: number
}

/**
 * A specific event that caused this webhook to fire, supported by this package version.
 */
export type Trigger =
    | ChatAddressedTrigger
    | ButtonPressedTrigger
    | SpResyncTrigger
    | PlayerMessagesTrigger
    | GrantRevokedTrigger
    | LayerActivityTrigger
    | RoomAddedTrigger
    | RoomRemovedTrigger

/**
 * A trigger object as it comes from the platform.
 * A superset of `Trigger` that includes placeholders
 * for new trigger types that may not be supported by this version of the SDK.
 * Avoids 400 responses from the bot triggered by Zod.
 */
export type IncomingTrigger =
    | Trigger
    | (TriggerBase & {
          // `string & {}` keeps autocomplete for the supported literals while still accepting anything else.
          type: string & {}
      })

/**
 * The JSON payload sent by a scribble.pub server when a hook-emitting event occurs in a room.
 * This is what your bot's HTTP server receives in the request body.
 */
export type HookRequest = {
    trigger: IncomingTrigger
}

/**
 * Payload to register or update the bot's webhook URL dynamically.
 * This is what the SDK sends to `POST /api/v0/bot/webhook/register`.
 */
export type RegisterWebhookPayload = {
    /**
     * The absolute `http`/`https` URL the platform should POST hooks to.
     */
    url: string
}

export type PrivacyPolicyPayload = {
    /**
     * The absolute `https` URL of your bot's privacy policy, or an empty string to remove it.
     */
    url: string

    /**
     * For an AI bot: the name of the AI provider, as people should read it. One line, at most 60 characters.
     */
    aiProvider?: string | undefined

    /**
     * For an AI bot: whether messages may be used to train AI, by you or your provider. People are told this when
     * asked to agree to your bot, and asked again when it changes. Left out, they are told you haven't said.
     */
    /** You run the model yourself: no other company's AI gets the messages. Not with `aiProvider`. */
    ownModel?: boolean | undefined
    trainsOnMessages?: boolean | undefined

    /**
     * For an AI bot: whether drawings it sees may be used to train AI. If not specified, it counts as yes: people are warned
     * before they draw where the bot sees drawings. If it changes from false, the permission to see drawings is taken back in every room.
     */
    trainsOnDrawings?: boolean | undefined
}

/**
 * The message an outbound chat message replies to, and which part of it to quote.
 *
 * Give exactly one of {@link OutboundReplyTarget.messageId} or {@link OutboundReplyTarget.localId}.
 */
export type OutboundReplyTarget = {
    /**
     * The room-global ID of the message to reply to, as delivered in
     * {@link ChatTriggerBase.messageId} or {@link RepliedMessage.messageId}.
     */
    messageId?: number | undefined

    /**
     * The {@link PutMessagePayload.localId} of one of your bot's own earlier messages.
     *
     * Lets a bot reply to something it posted without fetching the room-global ID.
     * Mutually exclusive with {@link OutboundReplyTarget.messageId}; passing both is rejected.
     */
    localId?: number | undefined

    /**
     * The rune offset in the target message where the quoted fragment starts.
     *
     * Rune (Unicode code point) indices, not JavaScript's UTF-16 code units — use
     * {@link quoteRange} to derive both quote fields from the text you want to quote.
     * Must be given together with {@link OutboundReplyTarget.quoteLength}.
     */
    quoteStart?: number | undefined

    /**
     * The length of the quoted fragment in runes.
     *
     * The platform slices the fragment out of the target message itself, so a bot can never
     * attribute text to someone who did not write it.
     *
     * The platform truncates or ignores out-of-range offsets rather than failing: a quote running
     * past the end of the target is cut short, and a `quoteStart` at or beyond the end drops the
     * quote entirely while the message still posts as a plain reply.
     */
    quoteLength?: number | undefined
}

/**
 * Tells the platform to post a chat message into the room as the bot, or with a {@link localId} it already used, to
 * change that message.
 */
export type PutMessagePayload = {
    text: string

    /**
     * Your own ID for this message, unique among your bot's messages in this room's chat.
     *
     * The platform gives it back as {@link RepliedMessage.localId}
     * which can help the bot match a reply against its own records without fetching room-global IDs.
     *
     * Putting a `localId` again changes the message instead of posting another one, as long as it exists (chat
     * messages expire after about two days): its {@link text} and {@link buttons} become what you send now, and
     * leaving out `buttons` removes them. Its {@link visibleTo}, {@link visibleToPrivileged} and {@link replyTo}
     * stay as the first put made them. If nothing changed, nothing happens, so a retry with the same `localId` is
     * safe. A message a moderator deleted stays deleted, and its `localId` stays taken until it would have expired.
     *
     * Send nothing or 0 to have no local ID: such a message is always posted as new.
     *
     * We recommend keeping an incremental counter in a DB. For single-instance, memory-only bots,
     * a simple solution with little risks can be setting the local counter to current unix time in milliseconds.
     *
     * Optional; 0 means no local ID. Must not exceed {@link MAX_LOCAL_ID}.
     */
    localId?: number | undefined

    /**
     * Makes this message a reply, optionally quoting part of what it replies to.
     */
    replyTo?: OutboundReplyTarget | undefined

    /**
     * Who can see the message, by the recipient keys of their triggers ({@link ChatTriggerBase.recipientKey}), not by user
     * IDs: at most {@link MAX_LAYER_REFS}. Recipients see a badge indicating restricted visibility. Omit it to show the
     * message to everyone; an empty list isn't accepted.
     *
     * If the key is expired, the user will not see the message. Nobody will see it if all keys are expires.
     *
     * A reply to the message is seen only by whoever sees both.
     */
    visibleTo?: string[] | undefined

    /**
     * Shows the message to privileged users ({@link ChatTriggerBase.privileged}), as they are at the time each one
     * reads the chat. With {@link visibleTo}, they see it in addition to the listed recipients. Either way they see a
     * badge indicating restricted visibility.
     */
    visibleToPrivileged?: boolean | undefined

    /**
     * Buttons under the message, at most {@link MAX_CHAT_BUTTONS}, for everyone who sees it unless a button is
     * {@link ChatButton.visibleToPrivileged}. A press reaches your
     * bot as a {@link ButtonPressedTrigger}. Give the message a {@link localId} to change them later, by editing it
     * with {@link PutMessageAction} or {@link SetButtonsAction}.
     */
    buttons?: ChatButton[] | undefined
}

/**
 * A button under a chat message of your bot ({@link PutMessagePayload.buttons}).
 */
export type ChatButton = {
    /**
     * 1 to 32 letters, digits, `-`, `_`, or `.`, unique among the message's buttons.
     */
    id: string

    /**
     * The text on the button, at most 40 characters.
     */
    label: string

    /**
     * What the button is about: any JSON, at most {@link MAX_MENU_PAYLOAD_BYTES} bytes. It stays on the server: a
     * press brings back the payload the button has then, in {@link ButtonPressedTrigger.payload}.
     */
    payload?: Json | undefined

    /**
     * Shows the button only to privileged users ({@link ChatTriggerBase.privileged}) among those who see the
     * message; no one else can press it. Unlike {@link PutMessagePayload.visibleToPrivileged}, there is no badge.
     *
     * @deprecated Use {@link showTo} with `"privileged"`. If both are given, both have to be met.
     */
    visibleToPrivileged?: boolean | undefined

    /**
     * Permissions granted to your bot when a user presses this button.
     */
    grants?: BotGrant[] | undefined

    /**
     * Whom the button is for ({@link ShowTo}). Leave it out for everyone.
     */
    showTo?: ShowTo[] | undefined
}

/**
 * Replaces the buttons of your bot's chat message, e.g. to remove a "Join" whose game has started, leaving its text
 * as it is. An empty list removes them. A press of a button that is gone doesn't reach your bot.
 */
export type SetButtonsAction = {
    type: "chat.setButtons"

    /**
     * The {@link PutMessagePayload.localId} of the message.
     */
    localId: number

    /**
     * At most {@link MAX_CHAT_BUTTONS}.
     */
    buttons: ChatButton[]
}

/**
 * A command of your bot, listed under your bot in the chat's bot menu so people don't have to remember what to type.
 * It is one of two kinds:
 * - With {@link text}, it puts the text into the input after a mention of your bot, which the client adds, to finish
 *   and send: a message that reaches your bot as a {@link ChatAddressedTrigger}.
 * - Without, it is an action, pressed like a {@link ChatButton}: nothing appears in the chat, and your bot gets a
 *   {@link ButtonPressedTrigger} from `source.chatCommands`, with the command's current {@link payload}. Only people
 *   who may write in the chat can press it.
 */
export type ChatCommand = {
    /**
     * 1 to 32 letters, digits, `-`, `_`, or `.`, unique among your bot's commands.
     */
    id: string

    /**
     * The command's name in the menu, at most 40 characters.
     */
    label: string

    /**
     * A longer description, shown under the label. At most 100 characters.
     */
    desc?: string | undefined

    /**
     * What goes into the input after the mention of your bot, at most {@link MAX_CHAT_COMMAND_TEXT} characters. It
     * may hold placeholders like `‹cells›` or `‹cells:1-5›` (a default after the colon): the first one is selected,
     * Tab goes to the next, and a message with one left isn't sent. Without placeholders the cursor goes to the end,
     * e.g. `fill empty cells with` suggests a prompt to finish. Leave it out for an action.
     */
    text?: string | undefined

    /**
     * An action's payload, like {@link ChatButton.payload}: any JSON, at most {@link MAX_MENU_PAYLOAD_BYTES} bytes,
     * kept on the server. Not with {@link text}.
     */
    payload?: Json | undefined

    /**
     * Lists the command only for privileged users ({@link ChatTriggerBase.privileged}); only they can press an
     * action. A command with {@link text} is only hidden: anyone can type it, so check
     * {@link ChatTriggerBase.privileged} when it arrives.
     *
     * @deprecated Use {@link showTo} with `"privileged"`. If both are given, both have to be met.
     */
    visibleToPrivileged?: boolean | undefined

    /**
     * Permissions granted to your bot when a user invokes this command. Cannot be used together with {@link text}.
     */
    grants?: BotGrant[] | undefined

    /**
     * Whom the command is for ({@link ShowTo}). Leave it out for everyone. A command with {@link text} is only hidden:
     * anyone can type it.
     */
    showTo?: ShowTo[] | undefined
}

/**
 * Replaces your bot's commands in the room's chat ({@link ChatCommand}); an empty list removes them. They belong to
 * the chat: clearing the canvas keeps them. Send them again when handling {@link SpResyncTrigger}, which also comes
 * after a restart that may have rolled them back. Sending the same list again changes nothing.
 */
export type SetCommandsAction = {
    type: "chat.setCommands"

    /**
     * At most {@link MAX_CHAT_COMMANDS}.
     */
    commands: ChatCommand[]
}

/**
 * Posts a chat message into the room as the bot, or changes the one with the same {@link PutMessagePayload.localId}.
 */
export type PutMessageAction = { type: "chat.putMessage" } & PutMessagePayload

/**
 * @deprecated The old name of {@link PutMessageAction}, accepted as the same action.
 */
export type AddMessageAction = { type: "chat.addMessage" } & PutMessagePayload

/**
 * @deprecated Use {@link PutMessagePayload}.
 */
export type AddMessagePayload = PutMessagePayload

/**
 * Where a new layer goes among the others.
 */
export type LayerPosition = {
    /**
     * - `top`: above all other ordinary layers (and below the overlay ones, if there are any).
     * - `bottom`: below all other layers, the background one included.
     * - `overlay`: an overlay layer on top of everything: nobody can put a layer above it, so people can't draw over
     *   it. Needs the `sp.overlay` permission in the room; without it, the layer is an ordinary one, as for `top`.
     * - `above`, `below`: right next to the layer given by {@link LayerPosition.layerId} or
     *   {@link LayerPosition.layerLocalId}, exactly one of them. If that layer is not there, the new one goes on top.
     *   Next to an overlay layer, the new layer is an overlay one too (with the permission), and next to an ordinary
     *   one it stays below the overlay layers.
     */
    at: "top" | "bottom" | "overlay" | "above" | "below"

    /**
     * The global ID of any layer, e.g. {@link FOREGROUND_LAYER_ID} or one from {@link ScratchpadLayerMessage.layerId}.
     */
    layerId?: number | undefined

    /**
     * The {@link PutLayerPayload.localId} of one of your bot's own layers.
     */
    layerLocalId?: number | undefined
}

/**
 * Creates your bot's layer or replaces the frames of the one it already has under the same `localId`.
 *
 * Putting a layer that already exists replaces its {@link PutLayerPayload.frameLocalIds}, its
 * {@link PutLayerPayload.drawRefs} and {@link PutLayerPayload.modRefs} (given or not), and its
 * {@link PutLayerPayload.animationMode} and {@link PutLayerPayload.playhead} if given:
 *
 * - **It keeps its place.** {@link PutLayerPayload.position} only places a new layer, so an update or a retry never
 *   moves it. Layers can't be reordered, by bots or people.
 * - **Retries are safe.** Sending the same `frameLocalIds` again changes nothing.
 */
export type PutLayerPayload = {
    /**
     * Your own ID for this layer, unique among your bot's layers in the room's drawing session.
     *
     * Required, as your own IDs identify everything you draw. Must not exceed {@link MAX_LOCAL_ID}.
     */
    localId: number

    /**
     * The frames of the layer, in the order they are played: your own IDs for them.
     *
     * - **New IDs create frames.** An ID the layer hasn't had yet makes a new, empty frame.
     * - **Repeated IDs repeat frames.** `[1, 2, 1, 3]` shows frame 1 twice, the same as "Repeat frame" in the UI.
     *   Frames are not copies: what is drawn on frame 1 shows on both of its ticks.
     * - **Missing IDs remove frames.** A frame left out of a later put is removed together with its objects.
     *   Using its ID again later creates a new, empty frame.
     *
     * Your frame IDs are unique across all your layers, so drawing on a frame takes only its ID, without the layer
     * ({@link PutObjectPayload.frameLocalId}). Giving a layer an ID that another of your layers already has makes the
     * whole action skipped (the SDK catches it within a request). Once a frame is removed, with its layer or left out of the program, its ID
     * is free again.
     *
     * Must not be empty; use {@link RemoveLayerAction} to remove a layer.
     */
    frameLocalIds: number[]

    /**
     * How the layer plays its frames. Without it, a new layer is `sequential`, and an existing one keeps its mode.
     */
    animationMode?: AnimationMode | undefined

    /**
     * For `roll` and `random` layers: a global animation group ID to join (from {@link ScratchpadLayerMessage.animationGroup}),
     * or `0` to start a new group. Cannot be combined with {@link PutLayerPayload.animationGroupLocalId}.
     * If neither is set, a new layer starts its own group and an existing layer keeps its current one.
     */
    animationGroup?: number | undefined

    /**
     * For `roll` and `random` layers: your bot's local ID for an animation group (must not exceed {@link MAX_LOCAL_ID}).
     * Your bot's layers in the same mode with the same `animationGroupLocalId` are grouped together without fetching
     * server IDs. Cannot be combined with {@link PutLayerPayload.animationGroup}.
     */
    animationGroupLocalId?: number | undefined

    /**
     * Where a new layer goes, e.g. `{at: "above", layerLocalId: 1}`. Without it, the layer goes on top of all others.
     * Ignored if the layer already exists.
     */
    position?: LayerPosition | undefined

    /**
     * For a `manual` layer: the frame it shows, as in {@link SetPlayheadAction.playhead}. Without it, a new layer
     * shows its first frame, and an existing one keeps its playhead.
     */
    playhead?: number | undefined

    /**
     * Who besides your bot may draw on the layer, or move lines onto it, by their user IDs as your bot gets them
     * in e.g., {@link ChatTriggerBase.userId}.
     *
     * - **Without it (or `null`), the layer is public** for drawing.
     * - **`[]` keeps it to your bot**: nobody else may draw on it.
     * - **Every put sets it.** Send it again with each update of a restricted layer, or the layer becomes public.
     * - **Others see the layer locked.** Their lines on it, and the lines they move there, are dropped.
     * - **It doesn't let anyone in.** People still need to be able to draw in the room.
     *
     * At most {@link MAX_LAYER_REFS} IDs.
     */
    drawRefs?: string[] | null | undefined

    /**
     * Who besides your bot may change the layer's frames in the UI: add, repeat, remove, and reorder them. Not remove
     * the layer, which is removing its last frame, nor change its animation mode or draw on it (see
     * {@link PutLayerPayload.drawRefs}). User IDs as in `drawRefs`. Without it (or `null`, or `[]`), only your bot
     * changes the layer; like `drawRefs`, every put sets it.
     *
     * Their edits don't use your frame IDs: a frame they add don't have it, and a later put without it removes it.
     *
     * At most {@link MAX_LAYER_REFS} IDs.
     */
    modRefs?: string[] | null | undefined

    /**
     * A custom display name for the layer, shown in the Layers panel alongside your bot's name.
     *
     * Without it, a new layer has no custom name and an existing one keeps its name. Pass `""` to clear it.
     * Single-line, at most {@link MAX_LAYER_NAME} characters.
     */
    name?: string | undefined
}

/**
 * Creates your bot's layer or replaces its frames. See {@link PutLayerPayload}.
 */
export type PutLayerAction = { type: "sp.putLayer" } & PutLayerPayload

/**
 * Removes your bot's layer, together with its frames and everything drawn on them.
 */
export type RemoveLayerAction = {
    type: "sp.removeLayer"

    /**
     * The {@link PutLayerPayload.localId} of the layer.
     */
    localId: number
}

/**
 * Draws an object or replaces your bot's object with the same `localId`.
 *
 * The object fields are the same as in {@link ScratchpadObjectMessage}.
 */
export type PutObjectPayload = {
    /**
     * Your own ID for this object, unique among your bot's objects in the room's drawing session.
     *
     * - **Replacing.** Sending another object under the same ID replaces the old one in place, under the same
     *   `objectId`. Onto another frame, it is drawn there as a new object.
     * - **Stacking order.** A new object is drawn on top of its frame, so objects stack in the order you send them
     *   (same as for people). A replacement keeps its place.
     * - **Reusable after removal.** Once the object is removed, by your bot or anyone else, the ID draws a new one.
     *
     * Required. Must not exceed {@link MAX_LOCAL_ID}.
     */
    localId: number

    /**
     * The frame to draw on by its global ID: {@link FOREGROUND_FRAME_ID}, {@link BACKGROUND_FRAME_ID}, or any other
     * layer's frame, as people can (e.g., from {@link ScratchpadLayerMessage.frames}).
     *
     * Give exactly one of `frameId` or {@link PutObjectPayload.frameLocalId}. If the frame is not there (e.g., its
     * layer was removed), nothing is drawn.
     */
    frameId?: number | undefined

    /**
     * The frame to draw on by your bot's own ID for it, one of the {@link PutLayerPayload.frameLocalIds} of your
     * layers. You don't need to give the layer: your frame IDs are unique across all your layers.
     */
    frameLocalId?: number | undefined
} & ScratchpadObjectPayload

/**
 * Draws or replaces your bot's object. See {@link PutObjectPayload}.
 */
export type PutObjectAction = { type: "sp.putObject" } & PutObjectPayload

/**
 * Removes your bot's object.
 */
export type RemoveObjectAction = {
    type: "sp.removeObject"

    /**
     * The {@link PutObjectPayload.localId} of the object.
     */
    localId: number
}

/**
 * Shows a frame of a `manual` layer ({@link AnimationMode}), to everyone.
 *
 * Give the layer by exactly one of `layerLocalId` or `layerId`, and the frame by exactly one of `frameLocalId` or
 * `playhead`. Nothing happens if the layer or the frame is not there.
 */
export type SetPlayheadAction = {
    type: "sp.setPlayhead"

    /**
     * The {@link PutLayerPayload.localId} of your bot's layer.
     */
    layerLocalId?: number | undefined

    /**
     * The global ID of any layer.
     */
    layerId?: number | undefined

    /**
     * Your bot's ID of the frame to show, one of the layer's {@link PutLayerPayload.frameLocalIds}.
     */
    frameLocalId?: number | undefined

    /**
     * Where in the frame program to stand, from 0 up to but not including 1: the layer shows
     * `frames[Math.floor(playhead * frames.length)]`. `Math.random()` shows a random frame without knowing how many
     * there are, and the position survives frames being added or removed.
     */
    playhead?: number | undefined
}

/**
 * A button of your bot's menu ({@link SetMenuAction}).
 */
export type MenuButton = {
    /**
     * Your own ID for the button, unique in the menu: 1 to 32 letters, digits, `-`, `_` or `.`.
     */
    id: string

    /**
     * The text on the button, at most 40 characters.
     */
    label: string

    /**
     * A longer description, shown on hover. At most 100 characters.
     */
    desc?: string | undefined

    /**
     * What the button is about, e.g. `{ do: "roll", die: 7 }`: any JSON, at most {@link MAX_MENU_PAYLOAD_BYTES} bytes.
     * It travels sealed with the button, so people can't read or change it, and a press brings back the payload the
     * person saw in {@link ButtonPressedTrigger.payload}.
     */
    payload?: Json | undefined

    /**
     * Permissions granted to your bot when a user presses this button.
     */
    grants?: BotGrant[] | undefined

    /**
     * Whom the button is for ({@link ShowTo}). Leave it out for everyone.
     */
    showTo?: ShowTo[] | undefined
}

/**
 * Replaces your bot's menu: its controls for the canvas, shown to everyone with your bot's entry among the people
 * who drew. A press reaches your bot as a {@link ButtonPressedTrigger}.
 *
 * Build the menu from your bot's memory and send it whole each time. It belongs to the drawing session: a canvas
 * clear removes it, and a drawing restored from the gallery brings it back (see {@link SpResyncTrigger}). It is
 * applied together with the rest of the answer. An empty list removes the menu.
 */
export type SetMenuAction = {
    type: "sp.setMenu"

    /**
     * At most {@link MAX_MENU_BUTTONS}.
     */
    buttons: MenuButton[]

    /**
     * A place on the canvas that opens the menu, over a button your bot draws there. It belongs to the menu: each
     * `sp.setMenu` replaces it, and one without it removes it.
     *
     * It needs the `sp.overlay` permission in the room and must be inside the area your bot has booked
     * ({@link ClaimAreaPayload}); otherwise the menu is set without it. When the booking ends or moves off it, the
     * hotspot is removed and the menu stays.
     */
    hotspot?: MenuHotspot | undefined
}

/**
 * A rectangle in canvas coordinates which opens your bot's menu when tapped. A drag that starts there still draws.
 * Clients outline it on hover and press, and enlarge a small one for fingers.
 */
export type MenuHotspot = {
    x: number
    y: number

    /**
     * At least {@link MIN_HOTSPOT_SIZE}.
     */
    width: number

    /**
     * At least {@link MIN_HOTSPOT_SIZE}.
     */
    height: number
}

/**
 * Replaces what your bot remembers about this canvas: any JSON, at most {@link MAX_MEMORY_BYTES} bytes, private to
 * your bot. Every trigger from the room brings it back in {@link TriggerContext.spMemory}. It belongs to the drawing
 * session, like the menu: a clear drops it.
 *
 * In an answer to a trigger, it applies only if the memory is still the one the trigger brought, on the same canvas;
 * otherwise none of the answer is applied, and the trigger comes again with the new memory. Two votes cast at once are both counted, without your bot doing
 * anything about it.
 */
export type SetMemoryAction = {
    type: "sp.setMemory"

    /**
     * The new memory, `null` to drop it. Must be strict JSON (omit keys instead of setting them to `undefined`).
     */
    memory: Json

    /**
     * For requests your bot makes on its own: the {@link ScratchpadMemoryMessage.rev} it read from
     * `getScratchpadState` (triggers carry `spMemory` rather than `rev`). The request fails with
     * 409 Conflict (with the current `spSession`, `spMemory`, and `rev` in the body), applying nothing,
     * if the memory has changed since. Leave it out to write regardless. Revisions start over on a new canvas,
     * so start the request with a {@link CheckSessionAction} too. Answers to triggers don't need either.
     */
    rev?: number | undefined
}

/**
 * Cancels the whole drawing of the request (all its `sp.*` actions) unless the room is still on the drawing session
 * your bot read, so a canvas clear since then doesn't put it into another drawing. The cancellation is silent. Chat
 * actions are not affected.
 *
 * It must come before the other `sp.*` actions of the request.
 */
export type CheckSessionAction = {
    type: "sp.checkSession"

    /**
     * The {@link ScratchpadSessionMetaMessage.currentSession} your bot read, e.g. `state.sessionMeta.currentSession`.
     */
    session: number
}

/**
 * Clears the canvas, as a person with the clearing permission would do, which your bot needs as well. Nothing
 * happens unless the room is still on `session` and the clearing timer allows a clear. It's applied after the
 * request's drawing, and isn't canceled by a {@link CheckSessionAction}.
 */
export type ClearAction = {
    type: "sp.clear"

    /**
     * The {@link ScratchpadSessionMetaMessage.currentSession} your bot read, e.g. `state.sessionMeta.currentSession`.
     */
    session: number
}

/**
 * A single operation your bot wants to perform in the room.
 * This is designed as a "Flat Discriminated Union", meaning the 'type' field
 * dictates which payload fields are required next to it.
 */
export type Action =
    | PutMessageAction
    | AddMessageAction
    | SetButtonsAction
    | SetCommandsAction
    | CheckSessionAction
    | ClearAction
    | SetViewAction
    | NotifyActivityAction
    | ReleaseGrantsAction
    | PutLayerAction
    | RemoveLayerAction
    | PutObjectAction
    | RemoveObjectAction
    | SetPlayheadAction
    | SetMenuAction
    | SetMemoryAction

/**
 * The JSON payload your bot server must return to scribble.pub.
 * This tells the platform exactly what actions to execute in the room.
 */
export type HookResponse = {
    actions: Action[]
}

/**
 * The JSON body returned with any non-2xx response from the API.
 */
export type ErrorResponse = {
    /**
     * A human-readable description of what went wrong, e.g. "Room is not found".
     */
    error: string
}

/**
 * Any message for a specific room. Currently only supports some scratchpad events, but will also be used for chat.
 *
 * As the scribble.pub platform evolves, new fields will be added to these payloads.
 * Your bot must ignore any unrecognized fields or message types.
 * Do not use strict JSON validation that fails on unknown keys.
 */
export type RoomMessage = ScratchpadMessage

/**
 * Messages that define and modify the scratchpad state.
 */
export type ScratchpadMessage =
    | ScratchpadSessionMetaMessage
    | ScratchpadLayerMessage
    | ScratchpadSetLayerOrderMessage
    | ScratchpadRollMessage
    | ScratchpadObjectMessage
    | ScratchpadLastEventIdMessage
    | ScratchpadMemoryMessage

/**
 * What your bot remembers about the canvas ({@link SetMemoryAction}), only in your bot's own state read and only once
 * it has written one.
 */
export type ScratchpadMemoryMessage = {
    type: "sp.memory"

    /**
     * Absent if your bot dropped it.
     */
    memory?: Json | undefined

    /**
     * Goes up with every change; give it as {@link SetMemoryAction.rev} to write only if nothing changed since.
     */
    rev: number
}

/**
 * The scratchpad's global event counter value, closing a state snapshot.
 *
 * Since some events may have been skipped (such as, object removal),
 * it may be larger than the event IDs received by other means.
 * Keep it as the cursor to resume partial updates from.
 */
export type ScratchpadLastEventIdMessage = {
    type: "sp.lastEventId"

    lastEventId: number
}

/**
 * Global metadata about the current drawing session in the room.
 *
 * Receiving this event begins a new drawing session, usually due to a room clear.
 * Bots should reset their local state (layers, frames, objects, last event ID) when receiving this to a complete empty state.
 * The default layers will be provided additionally with the standard {@link ScratchpadLayerMessage} message.
 */
export type ScratchpadSessionMetaMessage = {
    type: "sp.sessionMeta"

    /**
     * An identifier for the current drawing.
     *
     * In theory, an old state can be restored in the same or even another room,
     * and it will have the same identifier as when the original drawing started,
     * but this is an exceptional behavior as for now.
     */
    currentSession: number

    /**
     * The ID of the event that created this metadata.
     *
     * Shares the counter over every `eventId`/`lastEventId` you receive.
     */
    eventId: number

    /**
     * Session's sequential ID for a room which has its gallery enabled.
     *
     * This is used for permalinks like https://scribble.pub/main/167 where 167 is the seqId.
     */
    seqId: number

    /**
     * The width of the room canvas. Every object coordinate is expressed in this space.
     */
    canvasWidth: number

    /**
     * The height of the room canvas. Every object coordinate is expressed in this space.
     */
    canvasHeight: number

    /**
     * How long each frame of the drawing's animations lasts, in milliseconds: 125 (8 frames per second) now, but 250
     * for older drawings. It may change again, so take it from here rather than hardcoding it.
     */
    animationTickMs: number
}

/**
 * A message that creates, updates, or deletes a scratchpad layer.
 *
 * The bot is expected to maintain a local state of layers. When this message arrives,
 * it should upsert the layer by its `layerId`, and also upsert/delete its frames accordingly.
 * If the `frames` array is empty, the layer was deleted.
 *
 * **Layers vs. Frames**:
 * - **Layers** define the top-level rendering z-index.
 * - **Frames** are a part of layers and contain the actual drawing objects.
 * At any single point in time, only one frame can be rendered per layer, picked by its
 * {@link ScratchpadLayerMessage.animationMode}.
 *
 * The rendering order of the objects on a layer/frame is by `objectId`, ascending.
 *
 * Read more about client-facing layers and animation frames at https://scribble.pub/docs/animations.
 */
export type ScratchpadLayerMessage = {
    type: "sp.layer"

    /**
     * A unique session-scoped identifier for the layer.
     *
     * Note: Layers, frames, and objects each have their own independent ID counters.
     */
    layerId: number

    /**
     * The IDs of the frames in this layer.
     * Frame IDs are room-global, and a specific frame ID belongs exclusively to one layer.
     *
     * If a new frame ID arrives, it should be created in the state.
     * If a layer arrives with an empty `frames` array, it means the layer was deleted.
     *
     * This is the layer's frame program: one entry per tick, in the order they are played. A frame shown for several
     * ticks (with "Repeat frame" in the UI) appears several times.
     */
    frames: number[]

    /**
     * How the layer plays its {@link ScratchpadLayerMessage.frames}.
     * See more at https://scribble.pub/docs/animations#animation-modes.
     */
    animationMode: AnimationMode

    /**
     * The last ID of the event that created or modified this layer.
     * This is a shared counter across all scratchpad events in the room, within the session.
     */
    lastEventId: number

    /**
     * Present on `manual` and `roll` layers: the frame shown is `frames[Math.floor(playhead * frames.length)]`
     * (see {@link SetPlayheadAction.playhead}).
     */
    playhead?: number | undefined

    /**
     * Present on `roll` and `random` layers: positive group ID shared by synchronized layers in the same mode.
     */
    animationGroup?: number | undefined

    /**
     * `true` on an overlay layer: one a bot made with `position: {at: "overlay"}`, kept above all the others.
     * Absent on ordinary layers.
     */
    overlay?: boolean | undefined

    /**
     * The custom name set on this layer by a bot ({@link PutLayerPayload.name}). Absent if unnamed.
     */
    name?: string | undefined

    /**
     * The {@link PutLayerPayload.localId} your bot gave this layer.
     *
     * Present only on your bot's own layers.
     */
    localId?: number | undefined

    /**
     * The IDs of the layer's frames by your bot's {@link PutLayerPayload.frameLocalIds} for them, e.g. `{"7": 103}`.
     *
     * Present only on your bot's own layers.
     */
    frameIdsByLocalId?: Record<number, number> | undefined

    /**
     * The {@link PutLayerPayload.animationGroupLocalId} assigned to this layer's animation group.
     *
     * Present only on your bot's own layers that have a local group ID.
     */
    animationGroupLocalId?: number | undefined
}

export type ScratchpadSetLayerOrderMessage = {
    type: "sp.layerOrder"

    /**
     * The order of layer IDs in the room.
     * Layers are ordered from bottom to top, with the first layer being the bottommost.
     * The bottommost layer is drawn on top of a white background.
     */
    order: number[]

    /**
     * The ID of the event that set this layer order.
     *
     * It is -1 in a state snapshot, where the order is defined only once when all layers are received.
     */
    lastEventId: number
}

/**
 * The room's last dice roll, a number from 0 (inclusive) to 1 (exclusive), which people make with `/roll` in the chat.
 *
 * Every layer in `roll` mode shows the frame at `frames[Math.floor(roll * frames.length)]`.
 */
export type ScratchpadRollMessage = {
    type: "sp.roll"

    roll: number

    /**
     * The ID of the event that made the roll. It is -1 in a state snapshot.
     */
    lastEventId: number
}

/**
 * Represents a drawn line on a frame.
 *
 * These messages are delivered in ascending `objectId` order,
 * representing the order in which they were drawn.
 * Since this matches the rendering order within a frame,
 * you can safely append incoming objects to your local state without sorting them,
 * and you can immediately draw them on top of the frame canvas as they arrive.
 *
 * An object with an `objectId` you already have replaces that object in place: bots can replace their objects.
 *
 * Expect missed object IDs. Erased objects keep their IDs but are never delivered.
 *
 * A fallback note: if the frame is not found, don't add the object.
 * This is not expected to happen, but it's better to handle it gracefully.
 */
export type ScratchpadObjectMessage = {
    type: "sp.object"

    /**
     * A unique session-scoped identifier for the object.
     *
     * Note: Layers, frames, and objects each have their own independent ID counters.
     */
    objectId: number

    /**
     * The ID of the frame that this object belongs to.
     */
    frameId: number

    /**
     * The ID of the event that last modified this object.
     */
    eventId: number

    /**
     * The {@link PutObjectPayload.localId} your bot gave this object.
     *
     * Present only on your bot's own objects, which lets a restarted bot find them again.
     */
    localId?: number | undefined
} & ScratchpadObjectPayload

export type ScratchpadObjectPayloadLineFloats = {
    /**
     * Simple lines.
     *
     * The server mostly uses viewport pos/delta-based lines with custom point serialization,
     * but currently, they will be converted for you to this simplified format by the server.
     *
     * Before 1.0, expect losing compatibility here.
     * It is planned to stop converting the lines to simplified format for precision and wire size efficiency.
     * The lines that are received as "line.floats" now will be received under a different type.
     *
     * This is also the format bots draw in ({@link PutObjectAction}), which is going to stay.
     */
    objectType: "line.floats"

    /**
     * The color of the line packed as `R << 24 | G << 16 | B << 8 | A`,
     * which is the same order as the CSS `#rrggbbaa` notation.
     *
     * Note that alpha is the *lowest* byte, not the highest: 0xff0000ff is opaque red.
     *
     * Use {@link rgbaToHex} for a ready-to-draw CSS string, or {@link rgbaToComponents} for the channels.
     */
    rgba: number

    /**
     * The width of the line.
     *
     * If 0, the polygon should be drawn as a filled polygon,
     * implicitly closed from the last point back to the first.
     *
     * Otherwise, the line should be drawn as a stroked line with the given width, round caps, and round joins.
     * (See https://developer.mozilla.org/en-US/docs/Web/API/CanvasRenderingContext2D/lineCap)
     *
     * When drawing, it must be between 0 and 100. Filled polygons and lines wider than 2.5 require the fill tool
     * permission in the room, the same as for people.
     */
    lineWidth: number

    /**
     * A flat array of coordinates `[x1, y1, x2, y2, ...]`.
     *
     * If there are fewer than 4 coordinates, the line should be drawn as a filled circle of radius `lineWidth / 2` around `[x1, y1]`.
     * It's worth explicitly handling this case because many APIs/libraries omit calls to moveTo/lineTo on the same point even with `lineCap` set to `"round"`.
     *
     * When drawing, it must contain from 1 to 2000 `[x, y]` pairs of finite numbers.
     */
    points: number[]
}

export type ScratchpadObjectPayload = ScratchpadObjectPayloadLineFloats

/**
 * The body returned by a scratchpad state fetch.
 *
 * The messages (re)build the scratchpad state and are closed by the session event counter,
 * {@link ScratchpadLastEventIdMessage}.
 */
export type ScratchpadStateResponse = {
    /**
     * The messages building the scratchpad state, in the order they must be applied.
     */
    messages: ScratchpadMessage[]
}

/**
 * Options for fetching scratchpad messages, left for future polling/delta parameters.
 */
export type GetScratchpadStateOptions = Record<string, never>

/**
 * Options for fetching a scratchpad's raster preview image.
 */
export interface GetScratchpadPreviewOptions {
    /**
     * A standard HTTP Date string (e.g., "Mon, 17 Aug 2026 13:43:50 GMT").
     * If provided, the server will return a 304 Not Modified if the image hasn't changed,
     * saving bandwidth.
     */
    ifModifiedSince?: string
}

/**
 * Options for fetching the site logo image.
 */
export interface GetLogoOptions {
    /**
     * Defines the color of the letter borders. Defaults to `"light"`, which draws them black to be shown over a light background.
     */
    theme?: "light" | "dark"

    /**
     * An `ETag` from a previous response. If provided, the server returns a 304 Not Modified when
     * nobody has drawn on the logo since, saving bandwidth.
     */
    ifNoneMatch?: string
}

/**
 * A rectangle on the {@link AREA_GRID_SIZE}×{@link AREA_GRID_SIZE} (12×12) logical canvas grid.
 *
 * Advisory ("gentleman's agreement") coordination: claiming an area reserves it against other
 * cooperating bots for the current drawing session without restricting drawing itself.
 */
export type Area = {
    /** Left column, integer in `0..11`. */
    x: number

    /** Top row, integer in `0..11`. */
    y: number

    /** Width in grid cells, integer in `1..(12 - x)`. */
    w: number

    /** Height in grid cells, integer in `1..(12 - y)`. */
    h: number
}

/**
 * An active area claim held by a bot in the room's current drawing session.
 */
export type ClaimedArea = Area & {
    /**
     * `true` if this claim belongs to your bot; omitted for other bots' claims.
     */
    mine?: true | undefined

    /**
     * When the claim expires, in seconds since the Unix epoch.
     */
    expiresAt: number
}

/**
 * Request body for `POST /api/v0/room/{room}/scratchpad/area`.
 *
 * The server atomically grants the first area in {@link areas} that does not overlap any other
 * bot's active claim in the current drawing session. Re-claiming replaces your bot's own claim
 * (or leaves it intact if none of the new candidates fit).
 */
export type ClaimAreaPayload = {
    /**
     * Candidate areas in order of preference (1 to {@link MAX_AREA_PREFERENCES}).
     */
    areas: Area[]

    /**
     * If given, the claim fails with 409 Conflict unless the room is still on this drawing session.
     */
    session?: number | undefined

    /**
     * How long the claim should stay active, in seconds (between {@link MIN_AREA_CLAIM_TTL_SECONDS}
     * and {@link MAX_AREA_CLAIM_TTL_SECONDS}; defaults to {@link DEFAULT_AREA_CLAIM_TTL_SECONDS}).
     */
    ttlSeconds?: number | undefined
}

/**
 * Response body of `POST /api/v0/room/{room}/scratchpad/area`.
 */
export type ClaimAreaResponse = {
    /**
     * The room's current drawing session.
     */
    spSession: number

    /**
     * The first candidate area that was free, or `null` if all candidates overlapped existing claims.
     */
    granted: Area | null

    /**
     * When the granted claim expires, in seconds since the Unix epoch. Omitted when `granted` is `null`.
     */
    expiresAt?: number | undefined

    /**
     * All currently occupied areas in this drawing session (including the newly granted one, if any).
     */
    occupied: ClaimedArea[]
}

/**
 * Options for releasing your bot's claimed area (`DELETE /api/v0/room/{room}/scratchpad/area`).
 */
export type ReleaseAreaOptions = {
    /**
     * If given, releases the claim only if the room is still on this drawing session.
     */
    session?: number | undefined
}

/**
 * Response body of `GET /api/v0/room/{room}/scratchpad/areas`.
 */
export type ListAreasResponse = {
    /**
     * The room's current drawing session.
     */
    spSession: number

    /**
     * All currently active area claims in this drawing session.
     */
    areas: ClaimedArea[]
}

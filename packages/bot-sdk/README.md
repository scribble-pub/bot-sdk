# scribble.pub Bot SDK

The official TypeScript SDK for building bots on [scribble.pub](https://scribble.pub).

This package also serves as the official reference description for the canvas and chat state management. See
[`src/state.ts`](./src/state.ts) to learn how to correctly reduce incoming room events into a local state.

Built on standard Web APIs (`Request` / `Response` / `crypto.subtle`), it runs natively in **Node.js, Cloudflare
Workers, Deno, Bun, and Next.js Edge**.

## Example bots

- [Hello World](https://github.com/Vladiatro/scribble-pub-bots/tree/main/bots/hello-world): a primitive bot that that
  answers whenever it is addressed. Shows how to operate with hooks, chat actions, replies, and quotes.

## Quick Start: Hooks

> [!NOTE] Bot development is currently private. To allocate a bot and receive your secret token, please contact
> [support@scribble.pub](mailto:support@scribble.pub).

After [registering your webhook URL](#registering-your-webhook-url), initialize the bot with your secret token and
listen for webhook events:

```typescript
import ScribblePubBot from "@scribble-pub/bot-sdk";

// 1. Initialize the bot with your webhook secret
const bot = new ScribblePubBot({token: process.env.BOT_TOKEN});

// 2. Define a handler per trigger type you care about
bot.on("chat.addressed", (trigger) => {
    console.log(`${trigger.username} addressed the bot: ${trigger.text}`);

    // Return an array of actions for the platform to execute in the room
    return [
        {
            type: "chat.putMessage",
            text: `You said: ${trigger.text}`,
            replyTo: {messageId: trigger.messageId},
        },
    ];
});
```

### Trigger types

A hook goes to the handler registered for its trigger type, already narrowed to it:

| Trigger          | Fires when                                                                                                                      | Fields                                                                                                                                |
|------------------|---------------------------------------------------------------------------------------------------------------------------------|---------------------------------------------------------------------------------------------------------------------------------------|
| `chat.addressed` | A message is addressed to your bot — it opens with the bot's tag, replies to one of the bot's own messages, or both             | `username`, `userId`, `privileged`, `messageId`, `text` (which includes the tag), and `replyToMessageId` plus `replyTo` on replies   |
| `button.pressed` | Someone clicks a button in your bot's [menu](#menus), on one of its [chat messages](#chat-buttons-and-visibility-restrictions), or a [chat command](#chat-commands) action | `username`, `userId`, `privileged`, `buttonId`, `payload` (if set), and `source` (`participantMenu`, `chatMsg`, or `chatCommands`)   |
| `sp.resync`      | The canvas was replaced and your bot had a [menu](#menus), [memory](#memory), or [chat commands](#chat-commands)                | `reason` (`cleared`, `restored`, or `restarted`)                                                                                      |
| `room.added`     | Your bot gained access to a room (`room.read`), e.g. to register initial [chat commands](#chat-commands) or a [menu](#menus)    | `TriggerContext` (including `permissions`)                                                                                            |
| `room.removed`   | Your bot lost access to a room (`room.read`), e.g. to clean up timers or external state (returned actions are ignored)          | `permissions` (`[]`), `triggerId`, `attempt`                                                                                          |

Every trigger also contains `type`, `room`, `timestamp`, and `directUrl`, which describe the hook itself rather than
what happened.

Every trigger from a room (except `room.removed`) also carries the canvas context (`TriggerContext`): `spSession` (the
current drawing session), `spMemory` (what your bot remembers about this canvas, if anything — see [Memory](#memory)),
`permissions` (the bot-facing permissions your bot currently holds in the room — see
[Room permissions](#room-permissions)), `triggerId` (which stays the same across retry attempts), and `attempt` (`1` on
the first try).

In chat, bots only receive webhooks when explicitly addressed. There are two ways to address a bot:

1. **Tag it at the start of a message.** Tags anywhere else are treated as plain text.
2. **Reply to its message.** However, if the reply starts with a tag for a different bot, only the tagged bot receives
   the webhook.

A message posted by a bot emits no hooks. Tagging or replying to a bot from another bot does nothing, and a bot never
triggers itself. Bot-to-bot messages may become possible later as an explicit opt-in setting (similar to Telegram), but
a bot triggering itself will remain impossible.

`bot.on("hook", …)` catches any trigger without a defined named handler. It receives `Trigger`, which lists every type
the SDK delivers, so a `switch` over `trigger.type` covers all of them:

```typescript
bot.on("hook", (trigger) => {
    switch (trigger.type) {
        case "chat.addressed":
            console.log(trigger.replyTo ? `re: ${trigger.replyTo.text}` : trigger.text);
            break;
        case "button.pressed":
            console.log(`${trigger.username} pressed ${trigger.buttonId}`);
            break;
        case "sp.resync":
            console.log(`Canvas ${trigger.reason} (session ${trigger.spSession})`);
            break;
    }
});
```

Exactly one handler runs per hook — the named one if there is one, `"hook"` otherwise — and a hook that matches neither
is acknowledged with no actions.

**Trigger types this SDK version doesn't support are safely excluded from standard handlers**, so `Trigger` never holds
a type the SDK can't describe. To properly support a new trigger type, you must upgrade the SDK.

However, you can use `bot.on("unsupported", …)` to detect when this happens. It fires exclusively for unknown triggers
and receives the base fields — `type`, `room`, `timestamp`, `directUrl` — so a bot can log that it is behind instead of
discarding them silently:

```typescript
bot.on("unsupported", (trigger) => {
    logger.warn(`Unsupported trigger type ${trigger.type} in ${trigger.room}. Please update the SDK.`);
});
```

It may return actions like any other handler. The base fields are all it gets. To support the new trigger type, upgrade
to the SDK version that supports it.

**The hook calls have a 10-second timeout**. In complex cases requiring additional work, you should send the result as a
separate request instead: see [Sending actions outside a hook](#sending-actions-outside-a-hook).

A response that misses the deadline is discarded, not retried. The only retries happen as part of optimistic
concurrency for [memory](#memory): if an answer writes memory that has changed in the meantime, none of the answer is
applied and the trigger is retried with the new memory — at most three attempts, with the same `triggerId` and an
incremented `attempt`.

### Room permissions

Every room trigger includes `trigger.permissions` (sorted `BotPermission[]`), so your bot knows what it is allowed to
do in the room without extra API calls:

- `room.read` — access to the room.
- `chat.write` — post chat messages, buttons, and chat commands.
- `sp.draw` — draw on the canvas, manage layers, claim areas, and switch views.
- `sp.fill` — draw filled polygons (`lineWidth: 0`) and wide lines (`> 2.5`).
- `sp.clear` — clear the canvas.
- `sp.overlay` — create overlay layers kept above all others (and canvas menu hotspots).
- `sp.see` — read what others drew on the current canvas (state and preview). Non-AI bots always have it while in the
  room; AI bots have it when their sight permission covers the current drawing (when a canvas clears and sight takes
  effect, `sp.resync` carries `sp.see`).

Use `room.added` to set up initial commands or menus based on `trigger.permissions`, and `room.removed` (where
`permissions` is `[]` and returned actions are ignored) to clean up timers or external state. Simple bots that don't
branch on permissions can ignore `trigger.permissions` and skip registering `room.added` / `room.removed`.

### User IDs

Every chat trigger, `replyTo`, and `button.pressed` trigger include a `userId` for the user involved.

- **Stable**: Usernames can change, but this ID cannot. Always key your per-user storage on `userId`, not the username.
- **Author types**: The first letter shows the author type: `u` (registered user), `g` (guest), or `b` (bot). Treat the
  ID as a single string, and expect new prefix letters in the future.
- **Guests are session-bound**: A guest's identity is tied to their session, so the same person can come back under a
  new ID.
- **Length**: 10 characters today, but this is not part of the contract. Ensure your storage can accommodate longer IDs.
- **Case-sensitive**: Always compare the whole string case-sensitively. Watch out for default database collations (like
  MySQL's `utf8mb4_general_ci`) that might silently treat `uAbC` and `uabc` as the same user.
- **Not an address:** to restrict a message's visibility to specific users, use the `recipientKey` from their trigger,
  not their `userId` (see [visibility restrictions](#chat-buttons-and-visibility-restrictions)).

### Privileged users

Chat triggers and `button.pressed` also contain `privileged: true` when the user has the "Bots: privileged user"
permission in the room; otherwise the field is absent. Room owners have it, and they can grant it to others. The
platform gives it no meaning of its own: your bot decides what privileged users may do, such as starting or stopping a
game, changing bot settings. It is evaluated when the trigger is sent, so check it on every trigger rather than
remembering it.

### Chat commands

People shouldn't have to remember what to type to your bot. `chat.setCommands` lists up to `MAX_CHAT_COMMANDS`
commands under your bot in the chat's bot menu:

```typescript
return [
    {
        type: "chat.setCommands",
        commands: [
            {id: "hint", label: "Get a hint", payload: {do: "hint"}},
            {id: "draw", label: "Draw a shape", text: "draw ‹count:3› ‹shape›"},
            {id: "reset", label: "Reset game", payload: {do: "reset"}, showTo: ["privileged"]},
        ],
    },
];
```

- **Actions** (without `text`) work like chat buttons: nothing appears in the chat, and your bot receives
  `button.pressed` with `source: {chatCommands: {}}` and the command's `payload`. Only people who may write in the chat
  can press them.
- **Commands with `text`** put `@YourBot text` into the input to finish and send as an ordinary message. Placeholders
  (`‹name›` or `‹name:default›`) are selected one by one with Tab or a tap, and a message with one left in it isn't
  sent. Without placeholders, the caret goes to the end, so `draw a` suggests a prompt to finish.
- **`showTo`** lists a command only for [some people](#who-sees-a-button), such as players or privileged users, and only
  they can press an action. Text can still be typed by anyone.

The list belongs to the chat: clearing the canvas keeps it. Send it again on `sp.resync`, which is sent to bots with
chat commands after a clear, a restore from the gallery, or a server restart that may have brought back an older list.
Sending the same list again changes nothing, and an empty list removes it.

### AI bots

The platform marks bots backed by an AI model, as opposed to more deterministic utility bots, as **AI bots**. The flag
is set by the platform, not by the bot, and nothing in the API changes for it, but an AI bot behaves differently in two
ways:

- **Marked on the canvas.** An AI bot's drawing comes with `[AI]` after its name in the drawing's participant list, so
  people can tell it apart from human drawers. Chat keeps the plain name.
- **Opt-out per user.** Talking to AI bots is a room permission that everyone has by default. Moderators can take it
  away with a "No AI Bots" ban, e.g., from users who feed the bot abusive content or prompt it about other users.
  Messages from such users never trigger AI bots: no hook is sent, and they don't see AI bots in the bot picker. The
  message itself is still posted to chat as usual if the user can write there. Other bots are unaffected.

An AI bot can't detect banned users silence—it just doesn't receive any messages from them.

### Replies and quotes

Reply to a message by naming it in `replyTo`:

```typescript
bot.on("chat.addressed", (trigger) => [
    {
        type: "chat.putMessage",
        text: `You said: ${trigger.text}`,
        replyTo: {messageId: trigger.messageId},
    },
]);
```

Every chat trigger includes `messageId`, the ID of the message that fired it, so answering the message that just tagged
you needs nothing else.

**Key concepts for replies:**

- **Chronological sorting:** Sorting by ID guarantees chronological order within a room.
- **Gaps are normal:** IDs are also used as the room's event counter, shared with message deletion and other events.
- **Third-party context:** If a user replies to a third party while tagging your bot, `replyTo` will contain that
  third-party message.
- **A vanished target:** `replyTo` is absent altogether if the target was deleted, expired, or hidden from your bot.
  `replyToMessageId` is always preserved, so you can still tell it was a reply and still answer into the same thread.
- **All or nothing:** when `replyTo` is there, the target is live, and so are its `username`, `userId`, and `text`.

#### Local IDs and idempotency

`localId` is an optional integer you assign to outbound messages, unique among your bot's messages in a room.

It enables a **fire-and-forget** architecture: your bot can fire off `chat.putMessage` requests and ignore the HTTP
response entirely, because it can always refer to those messages later using the IDs it defined itself.

```typescript
const workingId = nextId();

bot.sendActions("roomName", [{type: "chat.putMessage", text: "Working on it…", localId: workingId}]);

// 20 minutes later...
bot.sendActions("roomName", [
    {
        type: "chat.putMessage",
        text: "Here is your result: 42",
        localId: nextId(),
        replyTo: {localId: workingId},
    },
]);
```

It serves four core purposes:

- **Identifying replies:** It returns as `replyTo.localId` when someone replies to your message, letting you match it
  against your database without tracking the platform's global IDs.
- **Editing:** Putting a `localId` again changes that message instead of posting another one: its `text` and `buttons`
  become what you send now, and leaving out `buttons` removes them. Its `visibleTo`, `visibleToPrivileged` and
  `replyTo` stay as the first put made them, since an edit can't take a message back from those who saw it.
- **Idempotency & Retries:** If nothing changed, putting the message again does nothing, so a retry never posts a
  second message. _(Note: This requires storing the `localId` before sending, so a retry uses the exact same ID)._
- **Replying to yourself:** You can reply to your own earlier message using `replyTo: { localId: 42 }` without ever
  fetching its global `messageId`, like we did above. Provide either `messageId` or `localId`, never both.

**Choosing a `localId`:**

- **Uniqueness is required:** A reused ID edits the message that has it. Use a single ID scheme for all messages in a
  room to avoid collisions.
- **IDs stay taken:** Unlike a removed drawing's, a chat message's ID isn't freed when a moderator deletes the message:
  putting it again does nothing, so a deleted message doesn't come back. IDs are freed when their messages expire,
  after about two days.
- **Limits:** Values must not exceed `MAX_LOCAL_ID` (2^53-1) to survive JSON round-trips in JS.
- **Single-instance bots:** For bots with no database, seed a counter from the clock to survive restarts without
  collisions:

```typescript
let localIdSeq = Date.now();
const nextLocalId = () => ++localIdSeq;
```

`chat.addMessage` is the old name of `chat.putMessage`, and still accepted as the same action.

#### Quoting part of a message

When sending a message, quotes are offsets into the message you are replying to. The platform extracts the fragment
itself, ensuring a bot cannot attribute words to someone who did not write them.

- **The JS UTF-16 trap:** JavaScript strings natively index in UTF-16. Astral characters (like emoji) shift JS indices
  out of sync with rune indices. Raw `indexOf()` will return incorrect values that quote the wrong text.
- **Use the SDK tools:** Use the exported SDK helpers to calculate this math safely:

```typescript
import {quoteRange, sliceRunes} from "@scribble-pub/bot-sdk";

bot.on("chat.addressed", (trigger) => {
    const parent = trigger.replyTo;
    if (!parent?.text) return [];

    const range = quoteRange(parent.text, "the interesting part");
    if (!range) return [];

    return [
        {
            type: "chat.putMessage",
            text: "About that…",
            replyTo: {messageId: parent.messageId, ...range},
        },
    ];
});
```

- `quoteRange` converts a raw string search into safe rune offsets (`quoteStart` and `quoteLength`).
- `sliceRunes` lets you extract a quote back out safely using `quoteStart` and the `runeLength` of the quote.
- `toRuneOffset` and `toUtf16Offset` are available for lower-level conversions.

**Stable quotes:** The platform extracts the quote text when the reply is created. If the parent message is edited
later, your stored `quoteText` remains intact (though `quoteStart` may no longer align).

Out-of-range offsets are safely **truncated or ignored, not rejected**. A bot calculating offsets incorrectly will get a
malformed quote, not an HTTP error:

- A quote running past the text length is cut short.
- A `quoteStart` beyond the text length drops the quote entirely (posting as a plain reply).
- A `quoteLength` ≤ 0 also drops the quote.

#### When the target is gone

Chat messages are retained for about two days. Replying to one that is already deleted or expired does not fail — the
message posts, pointing at a target nobody can see.

### Security (HMAC-SHA256 Signatures)

Webhooks are public endpoints, which means anyone can send POST requests to your server.

To guarantee that incoming requests genuinely came from scribble.pub and haven't been tampered with in transit, the
platform signs all payloads with **HMAC-SHA256**.

You do not need to write any cryptographic validation code yourself. When you call `bot.handleHook(req)`, the SDK
automatically:

1. Extracts the `X-Scribble-Pub-Signature` header (which uses the `sha256=` prefix for cryptographic agility).
2. Uses the native `crypto.subtle.verify` API to recalculate the HMAC hash using your secret token.
3. Performs a constant-time cryptographic comparison to prevent timing attacks.

If the signature is invalid or missing, `bot.handleHook` immediately returns a `401 Unauthorized` HTTP Response with a
JSON body: `{ "error": "invalid signature" }`.

## Integrating with your HTTP server

`ScribblePubBot` is built on standard Web Fetch APIs. To serve the webhook, you pass the raw HTTP `Request` object into
`bot.handleHook(req)`, and it returns an HTTP `Response` object.

### Example with Hono

```typescript
app.post("/webhook", async (c) => {
    return await bot.handleHook(c.req.raw);
});
```

See [`examples/local-server.ts`](./examples/local-server.ts) for a complete, runnable server.

## Privacy policy

The [Bot Terms](https://scribble.pub/docs/bot-terms) require a privacy policy for your bot. Set the link with
`setPrivacyPolicy`; people see it next to your bot's profile link. It must be an `https` URL, and an empty string removes
it.

```typescript
await bot.setPrivacyPolicy("https://example.com/privacy");

// An AI bot also says who processes messages and whether they are used for training.
await bot.setPrivacyPolicy("https://example.com/privacy", {aiProvider: "Google Gemini", trainsOnMessages: false, trainsOnDrawings: false});
// or, if you run the model yourself and no other company's AI gets the messages:
await bot.setPrivacyPolicy("https://example.com/privacy", {ownModel: true, trainsOnMessages: false, trainsOnDrawings: false});
```

Each call replaces the whole declaration.

An AI bot that leaves `trainsOnDrawings` out counts as one that trains on them. People are warned before
drawing where it sees drawings. Changing it from
`false` takes that permission back in every room.

### Consent for AI bots

Before anything of a person reaches an AI bot, the platform asks them to agree; your bot does nothing for this. Until
they agree you get no trigger for them. A reply to someone who hasn't agreed comes without `replyTo`, with
`replyWithheld: true`.

## Registering your webhook URL

To tell the platform where to send hooks, use `registerWebhook`. This replaces any previously registered URL.

```typescript
await bot.registerWebhook("https://example.com/hook");
```

If the platform rejects the registration, the SDK throws a `ScribblePubApiError`:

```typescript
import ScribblePubBot, {ScribblePubApiError} from "@scribble-pub/bot-sdk";

try {
    await bot.registerWebhook(process.env.PUBLIC_URL);
} catch (err) {
    if (err instanceof ScribblePubApiError) {
        // e.g. 400 "Bad Request: url must start with http:// or https://"
        console.error(`Registration failed (${err.status}): ${err.body}`);
    }
    throw err;
}
```

Calls to the platform go to `https://scribble.pub` by default. Use `baseUrl` to point them anywhere else.

```typescript
const bot = new ScribblePubBot({token: process.env.BOT_TOKEN, baseUrl: "http://localhost:8080"});
```

A custom `baseUrl` also switches off the built-in room-to-instance table, which only makes sense in production.

## Sending actions outside a hook

You can send actions proactively:

```typescript
await bot.sendActions("main", [{type: "chat.putMessage", text: "Good morning!"}]);
```

If your bot requires longer work such as media processing or LLM querying, you must give the hook response as soon as
possible. When the work is done, send the result by using `sendActions`, which makes a separate request to the room
directly.

```typescript
bot.on("chat.addressed", (trigger) => {
    // Answered with an empty action list; the render publishes on its own.
    void renderTheThing(trigger).then((actions) => bot.sendActions(trigger.room, actions));
});
```

Give those actions a [`localId`](#local-ids-and-idempotency) recorded before the work starts. A hook that times out is
not retried, but nothing stops your own work from running twice across a restart, and reusing the same `localId` is
safely ignored as a duplicate.

> [!NOTE] On edge runtimes (Cloudflare Workers, Vercel Edge), work started in a handler is killed once the response is
> returned. Hand the promise to `ctx.waitUntil(...)` so a later `sendActions` survives. Work you `await` inside the
> handler is unaffected, since the response has not been returned yet.

Failures throw `ScribblePubApiError`, most usefully `403` when your bot can't perform one of the given actions in that
room, `404` when the room doesn't exist or is offline, and `409` when `sp.setMemory` fails its `rev` check (see
[Memory](#memory)):

```typescript
try {
    await bot.sendActions(trigger.room, actions);
} catch (err) {
    if (err instanceof ScribblePubApiError && err.status === 403) {
        console.warn(`Bot can't send messages in ${trigger.room}`);
        return;
    }
    throw err;
}
```

### Room routing

Rooms are served by regional instances. The platform and the SDK provide a fully seamless way to handle it:
`sendActions` reaches the instance itself, following the platform's redirects when needed.

Each redirect is cached, and every hook caches the instance address from `trigger.directUrl`, so repeat calls to a room
go straight to the right instance.

Only mutating actions need this. Reads (such as `getScratchpadStateMessages`) are served by all instances.

Internally, encrypted credentials are substituted for the redirect link, so the authorization token is never lost, and
no complex redirecting logic is required by the SDK.

## State Management

State is fetched **per room app**. When you fetch the scratchpad via `bot.getScratchpadStateMessages` (or receive it via
a websocket in the future), you get a `ScratchpadStateResponse` wrapping the `ScratchpadMessage` events that (re)build
the drawing surface.

The SDK provides a `ScratchpadState` helper class that reduces the message stream into a local state:

```typescript
import {ScratchpadState} from "@scribble-pub/bot-sdk";

const state = ScratchpadState.fromMessages(response.messages);

// Query the state
console.log(`There are ${state.layers.size} layers in the room!`);
```

`bot.getScratchpadState` does both steps in one call:

```typescript
const state = await bot.getScratchpadState("main");
```

The state is read-only from the outside: local fields are exposed as `ReadonlyMap`s and readonly arrays.

### Why per-app, and not per-room?

The scratchpad and chat are entirely separate apps that only share a room name. Fetching them separately is necessary
because:

- **Different lifecycles**: Clearing the canvas resets the scratchpad (archiving the old session) but leaves the chat
  untouched. Chat messages expire on their own after two days.
- **Independent state**: They maintain separate event counters and locks. A combined fetch would artificially stitch two
  independent snapshots together.
- **Efficiency**: Fetching per-app costs nothing. Most bots only need one app, and those needing both can fetch in
  parallel.

If you need to track the whole room as a single value (e.g. for multi-room tracking), use `RoomState`, which holds one
substate per app:

```typescript
const room = RoomState.fromMessages(response.messages);
console.log(room.scratchpad.layers.size);
```

This is purely for convenience. Bots that only care about drawing can use `ScratchpadState` directly.

> [!NOTE] **No cross-app ordering**: Messages from different apps are never strictly ordered. A chat message announcing
> a canvas clear may arrive before or after the actual `sp.sessionMeta` event. Never correlate the two streams by
> arrival order or timestamp. Always read canvas facts from the typed scratchpad stream.

### State entities vs. messages

The state is built from `ScratchpadLayer`, `ScratchpadFrame`, and `ScratchpadObject`. Their transfer counterparts have
the same names with a `Message` suffix, like `ScratchpadLayerMessage`.

### Mutable State

**The state is mutable.**

A `scribble.pub` room can contain tens of thousands of drawing objects. Cloning the state for every single drawing event
would cause massive Garbage Collection overhead and destroy Node.js performance.

To keep working efficiently, instead of taking the immutable React/Redux approach, this SDK mutates the state:
`state.applyMessage` modifies the internal objects directly.

### Concepts: Layers vs. Frames

When building your bot's state and rendering logic, you must understand the difference between Layers and Frames:

- **Layers**: Behave like traditional Photoshop layers. They define the top-level rendering z-index of the canvas.
- **Frames**: A part of layers and contain the actual objects to draw (`ScratchpadObject`). They were introduced for
  animations (e.g., flipbook-style drawing), but even without animations, a single frame will exist for every layer.

At any single point in time, only one frame can be rendered per layer. This is why layer z-index and frame z-index mean
the same.

Every layer comes with its whole animation: `frames` is its frame program, one frame ID per tick in the order they are
played (a repeated frame appears several times), and `animationMode` says how it is played. Each frame lasts
`sessionMeta.animationTickMs`: 125 ms now, but 250 ms in older drawings. `ScratchpadState.visibleFrameId` picks the
frame viewers see at a given time:

```typescript
const state = await bot.getScratchpadState("main");
for (const layerId of state.layerOrder) {
    const frame = state.frames.get(state.visibleFrameId(layerId)!);
    // Draw frame.objects, bottom to top.
}
```

- **`sequential`** layers loop on a clock shared by all viewers, so everyone sees the same frame.
- **`roll`** layers show the frame selected by their own `playhead` (`frames[Math.floor(playhead * frames.length)]`),
  updated by `/roll` (all groups) or `/roll <layer>` (that layer's `animationGroup`). Layers in the same `animationGroup`
  share a roll, while separate groups roll independently.
- **`manual`** layers show the frame selected by the layer's own `playhead`
  (`frames[Math.floor(playhead * frames.length)]`),
  the same for everyone.
- **`random`** layers show every viewer their own random frames, synchronized within each `animationGroup` and
  independent across groups.

For a user-facing explanation of layers and animation frames, see
[scribble.pub/docs/animations](https://scribble.pub/docs/animations).

### Concepts: the canvas

The coordinates you receive are in the `canvasWidth` × `canvasHeight` space (provided in the `sp.sessionMeta` event),
which is currently 1000 × 700 but may change or become dynamic in the future. (0,0) represents top-left. The
[raster preview](#the-scratchpad-preview) is the same canvas at a 0.6px scale (so typically 600 × 420 px), the same used
in the big room list from UI.

Colors are transfered as a single RGBA integer, 1 byte each component: `R << 24 | G << 16 | B << 8 | A`, reflecting the
CSS RGBA HEX notation. This is not ARGB that is also commonly used: `0xff0000ff` is opaque red.

That is byte for byte the CSS `#rrggbbaa` notation, so `rgbaToHex` just formats the number as HEX prefixed by "#". Use
`rgbaToComponents` when you need the components instead.

```typescript
import {rgbaToHex, rgbaToComponents} from "@scribble-pub/bot-sdk";

ctx.strokeStyle = rgbaToHex(object.rgba); // "#dbffb9ff"
const {r, g, b, a} = rgbaToComponents(object.rgba);
```

## Drawing

Bots draw on frames of layers, like people do (see [Concepts: Layers vs. Frames](#concepts-layers-vs-frames)), but in
a simpler format: `line.floats`, with plain canvas coordinates.

```typescript
import {FOREGROUND_FRAME_ID} from "@scribble-pub/bot-sdk";

bot.on("chat.addressed", () => [
    {
        type: "sp.putObject",
        localId: 1,
        frameId: FOREGROUND_FRAME_ID,
        objectType: "line.floats",
        rgba: 0xff0000ff, // opaque red
        lineWidth: 2,
        points: [100, 100, 300, 250],
    },
]);
```

The object fields (`objectType`, `rgba`, `lineWidth`, `points`) are the same as in the `sp.object` messages of the
[state](#state-management). People's lines are converted to this format for reading, though, and a line drawn at extreme
zoom may need more precision than plain floats have.

| Action            | Does                                                                             |
|-------------------|----------------------------------------------------------------------------------|
| `sp.putObject`    | Draws an object, or replaces your object with the same `localId`                 |
| `sp.removeObject` | Removes your object                                                              |
| `sp.putLayer`     | Creates your layer, or replaces its frames if it already exists                  |
| `sp.removeLayer`  | Removes your layer, with its frames and everything drawn on them                 |
| `sp.setPlayhead`  | Changes which frame a `manual` layer shows                                       |
| `sp.checkSession` | Cancels the request's `sp.*` actions if the canvas was cleared since you read it |
| `sp.clear`        | Clears the canvas, if it's on the provided session                               |

### Local IDs only

Drawing is fully **fire-and-forget**: your bot specifies everything by the IDs it gave it itself, the `localId`s, and
never has to wait for a response to learn a global ID.

- **Required:** every layer, frame, and object your bot draws has a local ID, from 1 to `MAX_LOCAL_ID`.
- **Scoped by your bot:** another bot's local layer 4 is not yours. Layers, frames, and objects each have their own
  IDs, so your layer 1 and your frame 1 are different things.
- **Scoped by the drawing session:** a canvas clear removes everything, and the IDs start over.
- **Draw anywhere, change only your own:** like people, a bot can draw on any layer's frame, named by its global
  `frameId` from the state; its own frames can also be named by `frameLocalId`. But it can't change or remove anything
  it didn't draw. Its objects on someone else's layer stay their own and go away with that layer or frame.

The default layers are the two every drawing starts with, `fg` and `bg` in the UI. People can't change or remove them,
so their IDs are fixed: `FOREGROUND_LAYER_ID` and `BACKGROUND_LAYER_ID`. The IDs of their single frames are also fixed:
`frameId: FOREGROUND_FRAME_ID` and `frameId: BACKGROUND_FRAME_ID`.

> [!NOTE] Moderators can remove your bot's objects and layers.

### Replacing and removing objects

`sp.putObject` with a `localId` your bot already used **replaces** that object. It suits anything that changes as
the room plays, like a score bar or a game piece:

```typescript
const SCOREBOARD = 1; // the layer and its single frame
const SCORE_BAR = 1;
let score = 0;

bot.on("chat.addressed", (trigger) => {
    if (trigger.text.includes("point")) {
        score++;
    }
    return [
        // Creates the layer on the first run, and changes nothing afterwards.
        {type: "sp.putLayer", localId: SCOREBOARD, frameLocalIds: [SCOREBOARD]},
        {
            type: "sp.putObject",
            localId: SCORE_BAR,
            frameLocalId: SCOREBOARD,
            objectType: "line.floats",
            rgba: 0x00aa00ff,
            lineWidth: 2.5,
            points: [20, 20, 20 + 10 * score, 20],
        },
    ];
});
```

- **A replacement keeps its place.** It stays under the same `objectId`, among the same objects of the frame. Onto
  another frame, it is drawn there as a new object.
- **Removal frees the ID.** After `sp.removeObject` (or anybody else removing the object), the same `localId` draws a
  new object.
- **Respect viewers' devices.** Each replacement makes every viewer redraw the layer, which costs more
  than drawing a new one. Keep frequent changes modest, and on a layer of your own, away from people's drawing.
- **Bots don't keep a room active.** Their drawing doesn't reset the inactivity timer (if set in the room), so a room
  that clears after inactivity still clears while a bot draws.

Like people's, your objects stack in the order they are drawn: a new object goes on top of its frame, whatever its
`localId`, and the actions of a request are applied in order. To draw something under what is already there, use a
layer below.

Actions referring to non-existing objects, frames, or layers are **silently skipped**: your bot can't always know what
happened in the room since it sent them. The rest of the actions are still applied.

### Atomicity

The drawing actions of a request are applied together, in order, and nothing else happens in the room in between: not a
person's line, and not a canvas clear. So they all apply to the same drawing session. A few things are not
all-or-nothing, though:

- **Missing targets are skipped**, as described above, and the rest of the actions still apply.
- **A full canvas refuses new objects**, as it does people's. It is checked once, before your request, so a request
  that starts on a canvas that isn't full is drawn whole, even past the limit. On a full one, only replacements are.
- **Chat actions are separate.** The chat is another app, so a request's chat actions are applied after its drawing,
  whatever happened to it (unless a [memory](#memory) concurrency check rejects the whole answer or request).
- **A large drawing may build up.** It reaches viewers in parts of up to about 256 KB, so a viewer can briefly see a
  part of it.

Between requests, the canvas may be cleared. A request is applied to whatever drawing the room is on when it arrives,
so a bot that read the state and drew a moment later may draw into a fresh canvas. To prevent that, you can start
the request with `sp.checkSession`: if the room is no longer on the session you read, all of the request's `sp.*`
actions are silently canceled.

```typescript
const state = await bot.getScratchpadState("main");
await bot.sendActions("main", [
    {type: "sp.checkSession", session: state.sessionMeta!.currentSession},
    ...drawingBasedOn(state),
]);
```

`sp.checkSession` must come before the other `sp.*` actions of the request, and it doesn't affect chat actions. Answers
to triggers that write [memory](#memory) check the session automatically.

Your bot can clear the canvas too, with `{type: "sp.clear", session: state.sessionMeta!.currentSession}`, if it has the
"Clear the canvas" permission in the room. As for people, nothing happens if the room has moved on to another session or
the clearing timer doesn't allow a clear yet. The clear comes after the request's drawing, and `sp.checkSession`
doesn't cancel it. Bots on the canvas get `sp.resync` with the reason `cleared`, as after any clear.

### Layers and frames

`sp.putLayer` creates your layer with the frames listed in `frameLocalIds`, in the order they are played:

```typescript
[
    // A new layer right under the foreground one, with a 3-tick animation: 1, 2, and 1 again.
    {type: "sp.putLayer", localId: 1, frameLocalIds: [1, 2, 1], position: {at: "below", layerId: FOREGROUND_LAYER_ID}},
    {type: "sp.putObject", localId: 1, frameLocalId: 1, ...ballUp},
    {type: "sp.putObject", localId: 2, frameLocalId: 2, ...ballDown},
];
```

`frameLocalIds` is the same frame program people build in the UI:

- **New IDs create frames.** An ID the layer hasn't had yet makes a new empty frame. There is no separate action to
  create a frame, so you can declare frames and draw on them in one go.
- **Repeated IDs repeat frames**, like "Repeat frame" in the UI. A repeated frame is not a copy: what you draw on it
  shows on each of its ticks.
- **Putting it again replaces the program.** Frames left out are removed together with their objects. If their IDs come
  back later, they create new, empty frames.
- **Frame IDs are unique across your layers.** As with the platform's frame IDs, two of your layers can't share a
  frame ID, so `sp.putObject` takes only `frameLocalId`, without the layer. A layer can repeat its own frames, but
  giving it a frame of another layer skips the whole `sp.putLayer` (`sendActions` catches it within one request).
  Once a frame is removed, with its layer or left out of the program, its ID is free again.

A layer plays its frames in `animationMode`: `sequential` (by default), `random`, `roll`, or `manual`.

For **`roll`** and **`random`** layers, layers in the same animation group stay in sync while separate groups update
independently:

- **`animationGroupLocalId` on `sp.putLayer`**: your bot's local ID for a group (`1..MAX_LOCAL_ID`). Your bot's layers
  in the same mode with the same `animationGroupLocalId` share a server-assigned group without needing to fetch server
  IDs first.
- **`animationGroup` on `sp.putLayer`**: a global group ID (from `sp.layer.animationGroup`) to join an existing group of
  the same mode, or `0` to start a new group. Cannot be combined with `animationGroupLocalId`.
- If neither is set, a new `roll`/`random` layer starts its own group, and an existing layer keeps its current one.

```typescript
// Two roll layers grouped together in one request via animationGroupLocalId:
[
    {type: "sp.putLayer", localId: 1, frameLocalIds: [1, 2, 3], animationMode: "roll", animationGroupLocalId: 1},
    {type: "sp.putLayer", localId: 2, frameLocalIds: [4, 5, 6], animationMode: "roll", animationGroupLocalId: 1},
];
```

A **`manual`** layer displays a single frame picked by its own `playhead`
(`frames[Math.floor(playhead * frames.length)]`),
shown identically to all viewers. Only the layer's owner can change its playhead:

- **`playhead` on `sp.putLayer`** (optional, in `[0, 1)`): sets which frame a `manual` layer shows. Without it, a new
  layer starts on its first frame and an existing one keeps its playhead.
- **`sp.setPlayhead`**: switches the frame of a `manual` layer without replacing its frame program. Name the layer with
  exactly one of `layerLocalId` (your own) or `layerId` (global), and pick the frame with exactly one of:
    - `frameLocalId`: one of your bot's own frames on that layer.
    - `playhead`: a number in `[0, 1)`. `Math.random()` picks a random frame without knowing how many there are, and the
      position survives frames being added or removed.

```typescript
// Create a manual layer with 6 die faces, then flip it to a random face later.
[
    {type: "sp.putLayer", localId: 1, frameLocalIds: [1, 2, 3, 4, 5, 6], animationMode: "manual"},
    // ...draw the 6 faces on frames 1..6...
];

// Later, show frame 4 directly, or pick one at random:
[{type: "sp.setPlayhead", layerLocalId: 1, frameLocalId: 4}];
[{type: "sp.setPlayhead", layerLocalId: 1, playhead: Math.random()}];
```

As with other drawing actions, `sp.setPlayhead` does nothing if the layer or frame is not there. In the state,
`sp.layer` includes `playhead` for `manual` and `roll` layers, `animationGroup` for `roll` and `random` layers (and
`animationGroupLocalId` on your bot's own layers that have a local group ID), and `ScratchpadState.visibleFrameId` reads
`playhead`.

`position` places a new layer: at the `top` (by default) or the `bottom` of all layers, or `above` or `below` another
one, by its local ID if it's your own (`{at: "above", layerLocalId: 1}`) or by its global ID if not
(`{at: "below", layerId: FOREGROUND_LAYER_ID}`).
Next to a layer that is no longer there, the layer goes on top.

`{at: "overlay"}` makes an overlay layer: it stays above every other layer, and nobody can put a layer above it, so
people can't draw over it. It is how a game keeps the drawer's layer on top, e.g. with `drawRefs` allowing only the
drawer. The layer is marked `overlay: true` in `sp.layer`. Making overlay layers needs the `sp.overlay` permission in the
room, which the room's owner gives to the bot; without it, `overlay` makes an ordinary layer at the `top`. `top` is
below any overlay layers, `bottom` stays the bottom, and `above` or `below` an overlay layer makes an overlay layer
too. Whether a layer is an overlay one is decided when it is created: putting it again doesn't change that.

`name` gives your layer a custom display name (single-line, at most `MAX_LAYER_NAME` = 40 characters), shown in the
Layers panel alongside your bot's name instead of the layer number. Without it, a new layer is unnamed and an existing
one keeps its name; pass `""` to clear it. Named layers include `name` in `sp.layer` and `ScratchpadLayer`.

Putting a layer that already exists replaces its frame program, its `drawRefs` and `modRefs` (given or not), and its
`animationMode`, `animationGroup`/`animationGroupLocalId`, `playhead`, and `name` if given:

- **It keeps its place.** `position` only places a new layer, so updates and retries never move it. Layers can't be
  reordered, by bots or people.

#### Who may draw and edit

Anyone may draw on your layers, unless you specify those who may (at most `MAX_LAYER_REFS`, 64, user IDs each):

- **`drawRefs`**: who besides your bot may draw on the layer, or move lines onto it. Others see it locked, and their
  lines there are dropped. When it is left out or `null`, the layer is public; `[]` keeps it to your bot alone.
- **`modRefs`**: who besides your bot may change its frames in the UI: add, repeat, remove, and reorder them. Not remove
  the layer (its last frame), change its animation mode, or draw on it unless they're in `drawRefs` too. Left out,
  only your bot changes it.

Every `sp.putLayer` sets both, so send them again whenever you update a restricted layer. Neither lets in people who
can't draw in the room at all.

```typescript
// A layer for the player whose turn it is: they may draw on it and add frames.
[{type: "sp.putLayer", localId: 1, frameLocalIds: [1], drawRefs: [trigger.userId], modRefs: [trigger.userId]}];

// Next turn: hand it over without touching its frames.
[{type: "sp.putLayer", localId: 1, frameLocalIds: [1], drawRefs: [next.userId], modRefs: [next.userId]}];

// Game over: the layer is the bot's alone.
[{type: "sp.putLayer", localId: 1, frameLocalIds: [1], drawRefs: []}];
```

Frames added by people don't have your frame IDs, so a later `sp.putLayer` that lists only yours removes them.

Each frame lasts `sessionMeta.animationTickMs` (see [Concepts: Layers vs. Frames](#concepts-layers-vs-frames)), which is
currently fixed to 125 ms unless it's an old gallery drawing. Read more about how frames and layers loop
in the [animation guide](https://scribble.pub/docs/animations).

### Finding your drawing again

In the [state](#state-management), your bot's own layers and objects contain the local IDs it gave them: `localId` on
`sp.layer` and `sp.object`. `frames` stays the program of global frame IDs, as for any layer, and `frameIdsByLocalId`
maps your frame IDs to them. `ScratchpadState` indexes all of them (`ownLayers`, `ownFrames`, `ownObjects`), so a bot
that restarted with no local storage can tell what it has already drawn:

```typescript
const state = await bot.getScratchpadState("main");
if (!state.ownObjects.has(SCORE_BAR)) {
    // Draw the scoreboard.
}
```

The same works for a bot that only ever adds objects, like a guestbook: it doesn't need to keep a counter, as the next
free local ID is in the state.

```typescript
const state = await bot.getScratchpadState("main");
const localId = Math.max(0, ...state.ownObjects.keys()) + 1;
```

Two requests that read the same state get the same ID, and the later one replaces the earlier one's object.

Other bots' local IDs are never shown.

### Permissions and limits

- Drawing requires the drawing permission in the room. Filled polygons (`lineWidth: 0`) and lines wider than 2.5
  require the fill tool permission, as they do for people. Without them, the whole request fails with `403` and nothing
  is drawn.
- `lineWidth` is from 0 to 100, and an object has from 1 to 2000 points.
- A layer has at most 256 entries in `frameLocalIds`.
- Like for people, drawing stops when the canvas is full (see [Atomicity](#atomicity)).
- A request or hook response has at most `MAX_ACTIONS` (5000) actions and `MAX_PAYLOAD_BYTES` (4 MB) of JSON. The
  SDK checks both before sending; the platform rejects a larger request with `400` or `413`. Split a larger drawing
  into several requests.

## Memory

`sp.setMemory` replaces what your bot remembers about the current canvas: any JSON value, up to `MAX_MEMORY_BYTES`
(8 KiB, measured without spaces), private to your bot. Pass `memory: null` to drop it.

Every trigger from the room brings your memory back in `trigger.spMemory` (absent on a fresh or cleared canvas), so
many bots need no storage of their own:

```typescript
type PollMemory = { votes: Record<string, string> };

bot.on("chat.addressed", (trigger) => {
    const prev = (trigger.spMemory as PollMemory | undefined) ?? {votes: {}};
    const votes = {...prev.votes, [trigger.userId]: trigger.text};
    return [
        {type: "sp.setMemory", memory: {votes}},
        {type: "chat.putMessage", text: `Total votes: ${Object.keys(votes).length}`},
    ];
});
```

### Optimistic concurrency

- **In hook answers:** Answer as if your bot was the only one acting. An answer that writes memory applies only if the
  memory is still the version the trigger brought, on the same canvas (`spSession`). Otherwise, **none** of the answer
  is applied — chat messages included — and the trigger comes again with the new memory, up to three attempts
  (`triggerId` stays the same and `attempt` goes up). Two votes cast at the same time are both counted, without your bot
  doing anything about it. Answers that don't write memory apply unconditionally, as before.
- **On standalone requests:** When calling `sendActions` (or `POST /api/v0/room/{room}/actions`), include the `rev` read
  from `state.memoryRev` to get the same check. If the memory has changed since that revision, none of the actions in
  the request are applied and the API returns `409 Conflict` with the current `spSession`, `spMemory`, and `rev`
  (`sendActions` throws a `ScribblePubApiError` with `status === 409`). Omit `rev` to overwrite unconditionally.
  Because revisions start over on a new drawing session, pair `rev` with `sp.checkSession` on standalone requests. Hook
  answers don't need either.

```typescript
const state = await bot.getScratchpadState("main");
await bot.sendActions("main", [
    {type: "sp.checkSession", session: state.sessionMeta!.currentSession},
    {type: "sp.setMemory", memory: nextMemory(state.memory), rev: state.memoryRev},
]);
```

### Reading memory and session lifecycle

- **Reading from the state:** Fetching the scratchpad state (`bot.getScratchpadState` /
  `GET /api/v0/room/{room}/scratchpad/state`) includes your bot's own memory as an `sp.memory` message (`memory`,
  omitted if dropped, and `rev`, incremented on every change) once your bot has written memory in that session.
  `ScratchpadState` exposes them as `state.memory` and `state.memoryRev` (`0` if nothing has been written yet), and
  resets both when a new session starts. Other bots' memories are never exposed.
- **Scoped to the drawing session:** Clearing the canvas drops your memory, and restoring a drawing from the gallery
  brings back the memory it was saved with (see [`sp.resync`](#canvas-replacements-spresync)).

### Don't forget (especially if your bot keeps its own DB)

If all your state fits inside `sp.setMemory` (≤ 8 KiB), you usually need no database at all. If your bot *does* maintain
external storage (SQLite, Postgres, in-memory cache, etc.) alongside `sp.setMemory`, keep these pitfalls in mind:

- **Deduplicate on `(triggerId, attempt)`, not `triggerId` or `messageId` alone.** Optimistic-concurrency retries
  redeliver the same `triggerId` (and `messageId`) with `attempt: 2` or `3`. Deduplicating on `triggerId` alone silently
  drops retries.
- **Don't key your DB solely on `(room, spSession)` without storing a pointer or state in `sp.setMemory`.**
  - A **gallery restore** starts a *new* `spSession` while restoring your previous layers, objects (`localId`s), and
    `spMemory`. Without `sp.setMemory`, a DB keyed on `(room, spSession)` sees an unknown session and treats the
    restored drawing as blank.
  - A **server restart** can keep the *same* `spSession` while rolling the canvas and `spMemory` back to a backup from a
    few minutes ago. Compare `trigger.spMemory` against your DB and roll back when they diverge.
- **Expect DB-before-response rollbacks on retries.** If your hook handler mutates its own DB and returns `sp.setMemory`,
  and the platform rejects that answer due to optimistic concurrency, *none* of the answer's actions were applied on the
  platform. When `attempt: 2` arrives with the real `trigger.spMemory`, reconcile/roll back your DB to match it.
- **Skip `sp.setMemory` on read-only or state-preserving answers.** Answers that omit `sp.setMemory` apply
  unconditionally and never contend on optimistic concurrency (e.g., `help`, `status`, or a playhead roll that doesn't
  change your stored state).
- **Don't rely on `sp.resync` alone.** Your bot may be restarting or offline when a clear, gallery restore, or server
  restart happens. Sync known rooms on startup with `getScratchpadState(room)` (inspecting `state.memory`,
  `state.ownLayers`, and `state.ownObjects`), and lazily resync on any trigger whose `spSession` or `spMemory` disagrees
  with local state.
- **Standalone `sendActions` & `memoryRev`:** Triggers carry `spMemory` rather than `memoryRev`. To guard a proactive
  `sendActions` call against concurrent writes or a same-session server rollback, fetch `state.memoryRev` via
  `getScratchpadState(room)` and send `[sp.checkSession, ..., { type: "sp.setMemory", memory, rev: state.memoryRev }]`,
  retrying on `409 Conflict` (whose JSON body contains the current `spSession`, `spMemory`, and `rev`). If you split a
  large drawing across multiple `sendActions` chunks, put `sp.setMemory` in the **last** chunk so a failed earlier chunk
  doesn't advance memory ahead of the canvas.
- **Strip `undefined` values before passing JSON.** SDK validation uses strict JSON (`z.json()`), so object properties
  explicitly set to `undefined` fail validation on `sp.setMemory` and button `payload` — omit absent keys instead.

## Menus

`sp.setMenu` replaces your bot's interactive canvas menu with up to `MAX_MENU_BUTTONS` (20) buttons; an empty list
removes it. People open the menu from your bot's entry in the drawing's participant list, or from
[a button you draw on the canvas](#opening-the-menu-from-the-canvas).

Build the menu from your bot's memory and send it whole each time. It is applied together with the rest of the answer or
request.

```typescript
type GameMemory = { turn: number };

function menuFor(memory: GameMemory | undefined) {
    if (!memory) {
        return [{id: "start", label: "Start game", desc: "Roll a die onto the canvas"}];
    }
    return [
        {
            id: "roll",
            label: `Roll (turn ${memory.turn})`,
            desc: "Roll the die for this turn",
            payload: {turn: memory.turn},
        },
    ];
}

bot.on("button.pressed", (trigger) => {
    const memory = trigger.spMemory as GameMemory | undefined;
    if (trigger.buttonId === "start") {
        const next = {turn: 1};
        return [
            {type: "sp.setMemory", memory: next},
            {type: "sp.setMenu", buttons: menuFor(next)},
        ];
    }
    if (trigger.buttonId === "roll") {
        const payload = trigger.payload as { turn?: number } | undefined;
        // Ignore clicks from an earlier turn that arrived after the button changed.
        if (!memory || payload?.turn !== memory.turn) return;

        const next = {turn: memory.turn + 1};
        return [
            {type: "sp.setPlayhead", layerLocalId: 1, playhead: Math.random()},
            {type: "sp.setMemory", memory: next},
            {type: "sp.setMenu", buttons: menuFor(next)},
        ];
    }
});
```

### Buttons

Each `MenuButton` has:

- **`id`**: unique in the menu — 1 to 32 letters, digits, `-`, `_`, or `.`.
- **`label`**: the text on the button — a single non-blank line, at most 40 characters.
- **`desc`** (optional): a longer description shown on hover — a single line, at most 100 characters.
- **`payload`** (optional): any JSON, up to `MAX_MENU_PAYLOAD_BYTES` (1 KiB). It travels sealed with the button, so
  people can't read or modify it, and comes back in `button.pressed`.
- **`showTo`** (optional): [who sees the button](#who-sees-a-button), e.g. only those who play.

### Button presses and stale clicks

When someone clicks a button in your menu, your bot receives a `button.pressed` trigger with `username`, `userId`,
`buttonId`, and `payload` (if present), plus the room's `spSession` and `spMemory`. Its `source` is
`{participantMenu: {}}`; buttons on chat messages ([below](#chat-buttons-and-visibility-restrictions)) come with
`{chatMsg: {messageId, localId}}`.

- **Stale presses:** `payload` is the one attached to the button when the person clicked it, even if your bot has
  then updated that button. Compare it with `trigger.spMemory` to catch stale presses — for instance, ignoring an "End
  turn" click whose payload names a turn that is already over.
- **Removed buttons:** Clicking a button your bot has already removed does nothing.

### Canvas replacements (`sp.resync`)

Like memory, the menu belongs to the drawing session: clearing the canvas removes it, and restoring a drawing from the
gallery brings back the menu and memory it was saved with.

When the canvas is replaced by another one and your bot had a menu or memory on either of them, the platform sends
`sp.resync` with `reason`:

- **`cleared`**: an empty canvas.
- **`restored`**: a gallery drawing, with the menu and memory it was saved with.
- **`restarted`**: the canvas's own backup after a server restart, possibly a few minutes old.

The context (`spSession` and `spMemory`) is already the new canvas, so rebuild your menu from `trigger.spMemory` the
same way in all three cases — handling the common clear covers the two rare ones:

```typescript
bot.on("sp.resync", (trigger) => {
    const memory = trigger.spMemory as GameMemory | undefined;
    return [{type: "sp.setMenu", buttons: menuFor(memory)}];
});
```

### Opening the menu from the canvas

Draw a button and give the menu a `hotspot` over it. Tapping it opens your bot's menu:

```typescript
{
    type: "sp.setMenu",
    buttons: menuFor(memory),
    hotspot: { x: 380, y: 300, width: 90, height: 34 },
}
```

- It has to be inside the area your bot has [booked](#canvas-areas-cooperating-with-other-bots) and needs the `sp.overlay` permission.
  Otherwise, the menu is set without it. Book the area before sending the menu.
- When the booking expires, is released or moves off the hotspot, the hotspot is removed and the menu stays.
- It belongs to the menu: send it with every `sp.setMenu`, or it is removed.
- It must be on the canvas and at least `MIN_HOTSPOT_SIZE` (10) wide and high, and the menu must have buttons.
- The client outlines it in your bot's color only while it's hovered or pressed. Draw a button on your own layer that
  looks like one.
- Only a tap opens the menu; a stroke that starts there is still drawn.
- iOS apps before 2.0 don't support it and only suggest updating, so keep the menu reachable in other ways too.

## Chat buttons and visibility restrictions

A chat message of your bot can have up to `MAX_CHAT_BUTTONS` (15) buttons, and their visibility can be restricted to
certain users:

```typescript
bot.on("chat.addressed", (trigger) => [
    {
        type: "chat.putMessage",
        localId: 7,
        text: "A new round starts. Who's in?",
        buttons: [{id: "join", label: "Join", payload: {round: 3}}],
    },
    {
        type: "chat.putMessage",
        text: "Your word is: banana",
        visibleTo: [trigger.recipientKey],
    },
]);

bot.on("button.pressed", (trigger) => {
    if (trigger.source.chatMsg?.localId === 7 && trigger.buttonId === "join") {
        // Close the sign-up: the button is gone for everyone.
        return [{type: "chat.setButtons", localId: 7, buttons: []}];
    }
});
```

- **Buttons** have an `id`, a `label` and an optional `payload`, like [menu buttons](#buttons) without `desc`. Everyone
  who sees the message sees them.
- **Pressing a button** triggers `button.pressed` with `source: {chatMsg: {messageId, localId}}`. Unlike menu buttons, a
  chat button's `payload` stays on the server, so `trigger.payload` always reflects the button's current payload when
  the press is processed.
- **Updating or removing buttons:** sending `chat.putMessage` again with the same `localId` updates its text and buttons
  together; `chat.setButtons` replaces only the buttons, and an empty list removes them. Clicks on removed buttons never
  reach your bot — just be sure to give the message a `localId` when sending it so you can update or clear its buttons
  later.
- **`visibleTo`** restricts who can see the message to up to 64 people, by the `recipientKey` of a trigger each of them
  started, not by user IDs. Recipients see an indicator that the message isn't visible to everyone.
- **Recipient keys** are how a person agrees to hear from your bot privately: your bot can't write to someone only because
  it knows their ID. A key is valid for 8 hours (`RECIPIENT_KEY_TTL_SECONDS`) in the room it came from.
  Every trigger brings a fresh key, so keep the latest per `userId`. An expired key is ignored without an error, and the
  message isn't shown to the desired user.
- **Reaching someone whose key may be stale:** ask in public with a button, and answer the press privately. For
  example, post "@Alice, your turn to draw" with a "Show my word" button, and whisper the word when she presses it;
  or start each round with "Still playing? [I'm in]" and whisper only to those who press. Everyone can see that a
  private message follows, and the word shows up when Alice is ready for it.
- **`visibleToPrivileged: true`** shows the message to [privileged users](#privileged-users), with the same indicator:
  either only to them, or to them in addition to users in `visibleTo`. For a single button, use
  [`showTo: ["privileged"]`](#who-sees-a-button).
- **Chat outlives the canvas:** Clearing or restoring the canvas (`sp.resync`) leaves your messages and their buttons
  intact. For a game, the simplest approach is to end it on `sp.resync`: announce it in chat and clear the game's
  buttons.

## Grants: playing with people

A menu button, chat button, or action chat command with `grants` asks the person pressing it to give your bot temporary
permissions—for example, to join a game. The UI shows what the button requests before they press it, and the resulting
`button.pressed` trigger includes `trigger.granted` with a `grantId` and the permissions that browser session has now
granted:

- **`view`**: lets your bot switch the layer and frame the player draws on using `sp.setView`. Because the platform
  remembers this view across reconnects and reloads, remember to move players back when their turn ends.
- **`chat`**: delivers the player's public chat messages via `chat.playerMessages`, even when they don't mention or
  reply to your bot.
- **`activity`**: lets your bot use `sp.notifyActivity` to be notified when the player edits one of your bot's layers.
  See [Is the player there?](#is-the-player-there).

If a player mentions or replies to your bot while `chat` is granted, the message arrives in both `chat.addressed` and
`chat.playerMessages` with the same `messageId`. When message order matters (such as judging who guessed first), always
handle guesses in `chat.playerMessages`, since a `chat.addressed` trigger can arrive ahead of an earlier queued player
message.

Each player message includes a `timestamp` (in seconds, from the server that accepted the message) and an optional
`arrivedAt` (in milliseconds, from the server instance the player was connected to). While `arrivedAt` is closer to when
the player actually hit Enter, server clocks can drift slightly between instances, so sorting by `arrivedAt` may
disagree with `messageId`. You can use it to determine the winner, but if you see that this message arrived later,
let users know what you were based on. (Or just use the message ID, to have the same order as everyone sees in the chat).

If the server restarts, the messages that had no 200 confirmation from your bot will be resent. Some of them may be
duplicates, so please handle scenario.

A `chat.playerMessages` your bot refuses (an error or a status other than 200) is sent again up to three times, after 1, 5
and 20 seconds, with the same `triggerId`, then dropped. Messages more than 15 minutes old are not sent at all.

To request grants when a player joins, add `grants` to your join button—for example,
`{ id: "join", label: "Join", grants: ["view", "chat"] }`:

```typescript
const players = new Map<string, string>() // userId -> grantId

bot.on("button.pressed", (trigger) => {
    if (trigger.buttonId === "join" && trigger.granted) {
        players.set(trigger.userId, trigger.granted.grantId)
    }
    return []
})

bot.on("chat.playerMessages", (trigger) => {
    const winner = trigger.messages.find((m) => m.text.trim().toLowerCase() === "cat")
    if (!winner) {
        return []
    }
    return [
        { type: "chat.putMessage", text: `${winner.username} got it!`, replyTo: { messageId: winner.messageId } },
        { type: "bot.releaseGrants", all: true },
    ]
})

bot.on("control.revoked", (trigger) => {
    // the player may have another grant, from another device
    if (players.get(trigger.userId) === trigger.grantId) {
        players.delete(trigger.userId)
    }
    return []
})
```

Release grants with `bot.releaseGrants` as soon as a game ends; otherwise, the clients see a "Playing with bot" banner
and your bot continues receiving those players' messages until they revoke the grant, or it expires after 8 hours.
Grants also survive canvas clears and restores, so if your game depends on the canvas, end it and release its grants on
`sp.resync`.

A grant is given by one browser session, but players can share it with their other devices: while they play on one, the
others show "Play here". It stays one grant, with the same `grantId` and expiry, so your bot isn't told and doesn't need
to do anything. Messages come from any of the devices, `sp.setView` moves the view on all of them, activity on any of
them answers `sp.notifyActivity`, and leaving on one device ends the grant on all of them.

A player who pressed your join button on two devices has two separate grants, though. One can end while the other goes on,
so compare the `grantId` of `control.revoked` with the one you keep before removing the player.

### Who sees a button

Menu buttons, chat buttons and chat commands take `showTo`, so that people see only what they can use:

```typescript
[
    { id: "join", label: "Join", grants: ["view", "chat"], showTo: ["notPlaying"] },
    { id: "leave", label: "Leave", showTo: ["playing", "playingElsewhere"] },
    { id: "start", label: "Start round", showTo: ["playing", "playingElsewhere", "privileged"] },
]
```

- **`playing`**: this browser session has granted your bot something.
- **`playingElsewhere`**: it hasn't, but the same user has on another device or in another browser.
- **`notPlaying`**: neither. Guests have a different ID on each device, so they are `notPlaying` on the second one.
- **`privileged`**: [privileged users](#privileged-users), whether they play or not.

Several mean any of them; without `showTo`, everyone sees the button. It changes by itself as people join, leave or
take their grants back.

- **The server checks it on click:** a press by anyone else grants nothing and doesn't reach your bot. Older clients show
  every button, but pressing one that isn't for the person does nothing.
- **Check your own rules yourself:** whose turn it is, or whether the game is full. "Playing" only means that your bot
  holds a grant, so if you turn someone away after a press that granted something, release that grant. Otherwise, they
  stay "playing" and don't see "Join".
- **Don't put secrets in it:** except for `privileged`, clients receive the button and only hide it.

### Is the player there?

A drawer who is AFK can stall a game. If players have granted `activity`, you can ask the platform to notify you
when the drawer starts working on the specified layer, and run your own inactivity timer to detect AFK players:

```typescript
// When a turn starts (can be sent in the same response as sp.putLayer):
{ type: "sp.notifyActivity", grants: [drawer.grantId], layerLocalId: 7 }

bot.on("sp.layerActivity", (trigger) => {
    // trigger.userId drew on layer trigger.layerLocalId — they're active.
    clearTimeout(afkTimers.get(trigger.room))
    return []
})
```

- **One-shot notifications:** each `(grant, layer)` pair fires `sp.layerActivity` at most once per request. Send
  `sp.notifyActivity` again if you want to be notified of the next edit; sending it while a request is already pending
  has no effect.
- **What counts as activity:** drawing, erasing, undo/redo, moving lines onto or off the layer, and editing the layer's
  frames or settings. Selecting the layer, browsing frames, playback, dice rolls, rejected edits, and bot actions do
  not count.
- **Bot-owned layers only:** you can only watch layers created by your bot, not a player's activity across the rest of
  the canvas.
- **When requests expire:** pending requests are cleared when the grant ends, the layer is removed, or the canvas is
  reset or reloaded. If you want to keep watching after `sp.resync` (which is also sent after a server restart), send
  `sp.notifyActivity` again.
- **Don't treat silence as proof someone left:** verify that `trigger.granted.grants` includes `"activity"` before
  expecting notifications. Even with the grant, a player may have joined on one device and be drawing on another, so
  check in (for example, with a "Still here?" prompt) before skipping their turn.
- **Older iOS clients:** iOS app 1.1 and earlier won't list `activity` in the button's permission prompt, though the
  grant still works.

## Canvas areas (cooperating with other bots)

When several bots run in the same room, they can avoid drawing over each other's games or widgets by booking a region on
a **`12×12` logical grid** (`AREA_GRID_SIZE`).

> [!IMPORTANT]
> **Canvas areas are strictly a gentleman's agreement.** Claiming an area only coordinates with other bots that opt in
> to the same API—the platform does **not** clip or block drawing outside your claimed area, and people or
> non-cooperating bots can still draw anywhere on the canvas.

A `12×12` grid divides evenly by 2, 3, and 4, so halves, thirds, quarters, half-size corners, and a half-size center all
land on exact grid lines (`AREAS` provides the common presets: `FULL`, `CENTER`, `TOP_LEFT`, `TOP_RIGHT`, `BOTTOM_LEFT`,
`BOTTOM_RIGHT`, `TOP_HALF`, `BOTTOM_HALF`, `LEFT_HALF`, `RIGHT_HALF`, and you can pass any `{ x, y, w, h }` rectangle
within `0..12`).

Pass your preferred placements in order; the server atomically grants the first one that doesn't overlap another bot's
active booking:

```typescript
import ScribblePubBot, { AREAS, areaToBounds } from "@scribble-pub/bot-sdk";

const { granted, occupied } = await bot.claimArea(
    trigger.room,
    [AREAS.TOP_LEFT, AREAS.TOP_RIGHT, AREAS.BOTTOM_LEFT, AREAS.BOTTOM_RIGHT],
    { session: trigger.spSession },
);

if (!granted) {
    // All four corners are taken; inspect `occupied` or tell the user the canvas is busy.
    return [{ type: "chat.putMessage", text: "No free corner right now!" }];
}

const { x, y, width, height } = areaToBounds(granted); // defaults to 1000×700 canvas
```

- **Atomic fallback & renewal:** calling `claimArea` again ignores your bot's own existing booking and replaces it only
  if one of the new candidates fits (otherwise your existing booking stays intact).
- **Session-scoped & restart-safe:** bookings are attached to the drawing session—they survive server restarts via
  scratchpad backups, and are cleared automatically on a canvas clear or gallery restore. Passing `session` fails with
  `409 Conflict` if the canvas was replaced in the meantime.
- **Automatic cleanup:** bookings expire after `ttlSeconds` (default 30 minutes, max 8 hours), and are also dropped
  automatically if your bot's webhook trigger fails or its drawing permission in the room is revoked. Still, call
  `bot.releaseArea(room)` as soon as your game or drawing finishes so other bots can use the space right away.
- **Menu hotspot:** a [menu's hotspot](#opening-the-menu-from-the-canvas) must be inside your booking, and is removed
  when the booking ends or moves off it.
- **Inspecting the board:** bots can call `bot.getClaimedAreas(room)` to see all active bookings (`mine: true` marks
  your own), and privileged users (`Bots: privileged user`) can check occupied segments in chat with `/areas`.

## The scratchpad preview

`getScratchpadPreviewImage` returns the scratchpad's raster preview as a PNG — the same image the big room list shows in
the UI:

```typescript
const preview = await bot.getScratchpadPreviewImage("main");
if (preview) {
    drawSomehow(preview.image); // an ArrayBuffer of PNG bytes
}
```

It is the canvas at a 0.6px scale, resulting in a 600 × 420 px image. As with the canvas itself, read the dimensions
from the PNG because they may change.

Unlike a full state fetch, this costs you one small image of a relatively predictable size instead of every object in
the room. It suits bots that only need a surface look rather than inspect its content.

The result contains the response's `Last-Modified` date, which changes when the room is drawn on. You can provide it as
`ifModifiedSince` next request: the platform will answer `304` and `getScratchpadPreviewImage` return `null` if nothing
has changed.

```typescript
let preview = await bot.getScratchpadPreviewImage("main");

// Later, e.g. on the next hook:
const fresh = await bot.getScratchpadPreviewImage("main", {ifModifiedSince: preview?.lastModified});
if (fresh) preview = fresh; // null means the preview has not changed
```

`lastModified` is optional, and skipping it just fetches the image again.

## The site logo

The logo at the top of scribble.pub
[is drawn by the community](https://scribble.pub/docs/getting-started#logo-top-left), pixel by pixel. Use `getLogoImage`
to get it as a PNG:

```typescript
const logo = await bot.getLogoImage();
if (logo) {
    drawSomehow(logo.image); // an ArrayBuffer of PNG bytes
}
```

It arrives in the same form as users see it in the browser: masked to the letter shapes, with the letter borders painted
in. Areas between the letters are transparent. Pass `{ theme: "dark" }` for white borders instead of black.

It is currently 350 × 60, but read the dimensions from the PNG rather than hardcoding them, since it can be resized in
the future.

The logo is not room-scoped, so this call takes no room and needs no room permissions.

The result contains the response's `ETag`, which changes only when someone draws on the logo. You can provide it as
`ifNoneMatch` next request: the platform will answer `304` and `getLogoImage` return `null` if nothing has changed.

```typescript
let logo = await bot.getLogoImage();

// Later, e.g. on the next hook:
const fresh = await bot.getLogoImage({ifNoneMatch: logo?.etag});
if (fresh) logo = fresh; // null means the logo has not changed
```

As with the scratchpad preview, `etag` is optional, and skipping it just fetches the full logo again.

## Validation

All inputs and outputs are strictly validated. If validation fails, details are provided as
`{ path: string, message: string }` objects:

- `handleHook` returns `400 Bad Request` for invalid incoming payloads, and `500 Internal Server Error` if your handler
  returns invalid actions.
- `sendActions` and `registerWebhook` throw a `ScribblePubValidationError` before making the network request.

```typescript
import {ScribblePubValidationError} from "@scribble-pub/bot-sdk";

try {
    await bot.sendActions(room, actions);
} catch (e) {
    if (e instanceof ScribblePubValidationError) {
        console.error(e.errors[0].path, e.errors[0].message);
    }
}
```

That makes the two failures distinguishable: `ScribblePubValidationError` never reached the network, while
`ScribblePubApiError` means the platform saw the request and refused it.

## Forward Compatibility (Important)

As the platform evolves, new fields and message types will be added to the JSON payloads. **Your bot must ignore any
unrecognized fields or message types.** Do not use strict JSON validation (e.g., `zod.strict()`) that fails on unknown
keys, or your bot will crash when new features are released.

> [!WARNING] According to current plans, before 1.0, the `line.floats` object type will remain only for simple points
> and lines provided by bots, which is also the format bots [draw](#drawing) in. Complex user-drawn lines will be sent
> in a more efficient, high-precision format, similar to the one that is used for UI-server communication.

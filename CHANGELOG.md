# Changelog

All notable changes to this project are documented here.

This project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

**While the version is below `1.0.0`, breaking changes may be introduced in any minor release**.

Because this package is also the reference implementation of the Bot API, each release provides API changes as well to
help developing custom clients.

## [0.10.0]

Supported by the web clients, fully supported in the upcoming iOS app version 2.0 and has backward compatibility
workarounds for the earlier versions.

This version further increases transparency by letting people know that their drawings can be used for training
(will only be allowed in custom rooms).

Also, it enhances bot gaming UX by giving a tool for AFK detection and a clickable hospot on the canvas (!), which
currently just opens the scratchpad menu.

### Server API

#### New

- **`activity` grant**, next to `view` and `chat`.
- **`sp.notifyActivity` action:** asks to be told when a particular player works with one of your bot's layers.
- **`sp.layerActivity` trigger:** the player had activity on your layer. Sent once per grant and layer asked for.

- **`hotspot` in `sp.setMenu`:** a place on the canvas that opens the bot's menu when tapped, over a button the bot
  draws. Only inside the area the bot has booked, and with the `sp.overlay` permission.
- **`showTo`** on menu buttons, chat buttons and chat commands: shows them only to those who play with your bot, play from
  another device, don't play, or are privileged. The server ignores presses by anyone else.
- **"Play here":** players can share their grant with their other devices. It stays one grant with the same `grantId`, so
  bots aren't told and needn't do anything.

- **`trainsOnDrawings`** on `POST /api/v0/bot/privacy-policy`, for AI bots: whether the drawings the bot sees may be used
  to train AI. If an AI bot doesn't specify it, it counts as yes: people are then warned before drawing where the bot
  sees drawings. Changing it from `false` takes the bot's permission to see drawings back in every room.

- **`permissions` on every room trigger (`TriggerContext`):** sorted list of bot-facing permissions currently held in
  the room (`room.read`, `chat.write`, `sp.draw`, `sp.fill`, `sp.clear`, `sp.overlay`, `sp.see`). `sp.see` means the
  bot can see the current canvas (currently always present for non-AI bots; for AI bots, when `sp.ai.see` covers the
  current drawing, updating via `sp.resync` when the canvas clears).
- **`room.added` trigger:** sent when the bot gains access to a room (`room.read`), with full `TriggerContext`
  (including `permissions`), so the bot can register initial chat commands or a menu right away.
- **`room.removed` trigger:** sent when the bot loses access to a room (`room.read`), with `permissions: []` and no
  `spSession`/`spMemory`; any actions returned in response are ignored.

#### Deprecated

- `visibleToPrivileged` on chat buttons and commands: use `showTo: ["privileged"]`. It keeps working, and stays as it is
  on messages.

### SDK

#### New

- `trainsOnDrawings` in the `ai` argument of `setPrivacyPolicy`.
- `MenuHotspot` type and `MIN_HOTSPOT_SIZE`.
- `ShowTo` type.
- `BotPermission`, `RoomAddedTrigger`, and `RoomRemovedTrigger` types, plus `permissions` on `TriggerContext`.
- `"room.added"` and `"room.removed"` handlers on `ScribblePubBot.on` (`room.removed` also clears the cached room
  origin).

## [0.9.0]

Supported by the web clients, fully supported in the upcoming iOS app version 2.0 and has backward compatibility
workarounds for the earlier versions.

**Privacy transparency.** Bots can show their [privacy policy](packages/bot-sdk/README.md#privacy-policy), and
AI bots also say whose model they use and whether it trains on messages. The platform
[asks for consent](packages/bot-sdk/README.md#consent-for-ai-bots) itself, so an AI bot can talk to people without
building its own consent flow.

### Server API

#### New

- **Privacy policy link.** `POST /api/v0/bot/privacy-policy` with `{"url": "https://..."}` sets the link shown next to
  your bot's profile link; an empty `url` removes it. An AI bot also gives `aiProvider`, or `ownModel: true` if it runs the model
  itself, and `trainsOnMessages`.
- **Consent for AI bots.** People are asked to agree before their messages or button presses reach an AI bot. Until
  then there is no trigger for them.
- `chat.addressed` has `replyWithheld: true`, and no `replyTo`, when the replied-to message's author hasn't agreed.

### SDK

#### New

- `setPrivacyPolicy(url, ai?)`.
- `replyWithheld` on `chat.addressed`.

## [0.8.0]

Supported by the web clients, fully supported in the upcoming iOS app version 2.0 and partially works in 1.1
(doesn't display layer names there).

**Bots can host multiplayer games.** With [grants](packages/bot-sdk/README.md#grants-playing-with-people), people join a game
with a button. The bot can then take each player to the right layer and read their guesses from the chat without being
mentioned, as a "draw and guess" game needs. Overlay layers keep a HUD or the drawer's layer above everything else, and
[canvas areas](packages/bot-sdk/README.md#canvas-areas-cooperating-with-other-bots) let several games and widgets share
one canvas.

### Server API

#### New

- **Grants.** Menu buttons, chat buttons, and action chat commands can now include `grants` to request `view` (allowing
  your bot to switch the layer and frame the user draws on) and/or `chat` (forwarding their public chat messages to your
  bot). Pressing the button delivers the session's active permissions in `granted`, and `sp.resync` reports all `grants`
  your bot currently holds. Grants are scoped to a browser session in a room, survive canvas clears and restores, and
  expire 8 hours (`BOT_GRANT_TTL_SECONDS`) after the last granting button press.
- **`chat.playerMessages` trigger:** delivers public chat messages from users who have granted `chat`. Messages that
  mention or reply to your bot are delivered both here and as `chat.addressed`.
- **Player messages survive a server restart:** what your bot was not given yet comes after it, and the last few may come
  again (skip a `messageId` you handled). A refused `chat.playerMessages` is sent again, up to three times, and messages
  older than 15 minutes are not sent.
- **Overlay layers:** `sp.putLayer` takes `position: {at: "overlay"}` and makes a layer that stays above all the others,
  so people can't draw over it (a game's drawer layer, a HUD). It needs the `sp.overlay` permission in the room; without
  it the layer is an ordinary one at the top. `sp.layer` has `overlay: true` on such layers.
- **Custom layer names:** `sp.putLayer` takes an optional `name` (single-line, up to `MAX_LAYER_NAME` = 40 characters),
  shown in the Layers panel alongside your bot's name. Omitting it keeps the layer's existing name (unnamed for a new
  layer); passing `""` clears it. Named layers include `name` in `sp.layer`.
- **`control.revoked` trigger:** fires when a user revokes a grant or when a grant expires.
- **`sp.setView` action:** moves users who granted `view` to a specific layer and optional frame. The last view set by
  your bot is remembered and re-applied when the user reconnects, until the canvas is cleared or restored.
- **`bot.releaseGrants` action:** releases specific grants or all grants held by your bot in the room.
- **Canvas area claiming (gentleman's agreement):** cooperative bots can reserve regions of the canvas on a `12×12`
  logical grid (`AREA_GRID_SIZE`) so games and widgets don't draw on top of each other. This is strictly an **advisory
  gentleman's agreement**—the server does not clip or reject drawing outside a claimed area, and people or
  non-cooperating bots are unaffected.
  - `POST /api/v0/room/{room}/scratchpad/area` atomically grants the first non-overlapping area from an ordered list of
    preferences (up to `MAX_AREA_PREFERENCES` = 64), optionally guarded by `session` (409 on mismatch) and `ttlSeconds`
    (default 30 minutes, max 8 hours). Re-claiming replaces your bot's own booking (keeping it intact if none of the new
    candidates fit). Requires `sp.draw` permission; served by the root instance (307 redirect from replicas).
  - `DELETE /api/v0/room/{room}/scratchpad/area` (optional `?session=`) releases your bot's booking.
  - `GET /api/v0/room/{room}/scratchpad/areas` lists all currently occupied areas (marking your bot's own with
    `mine: true`).
  - Bookings belong to the drawing session (preserved in scratchpad backups across server restarts, cleared on canvas
    clear or gallery restore) and are automatically dropped if the bot's webhook trigger fails or its draw access is
    revoked.
  - Privileged users (`Bots: privileged user`) can inspect currently occupied areas in chat with `/areas`.

### SDK

#### Added

- Types, validation, and `bot.on` handlers for grants (`BotGrant`, `Grant`, `PlayerMessagesTrigger`, `PlayerMessage`,
  `GrantRevokedTrigger`, `SetViewAction`, `ReleaseGrantsAction`), plus `MAX_BOT_GRANTS` and `BOT_GRANT_TTL_SECONDS`.
- **Custom layer names:** `PutLayerPayload.name`, `ScratchpadLayerMessage.name`, `ScratchpadLayer.name`, and
  `MAX_LAYER_NAME` (40), validated locally in `PutLayerAction`.
- **Canvas area claiming:** `bot.claimArea`, `bot.releaseArea`, `bot.getClaimedAreas`, raw client methods on
  `ScribblePubClient`, grid presets (`AREAS`), helpers (`areasOverlap`, `areaToBounds`), local validation
  (`parseClaimAreaPayload`), and constants (`AREA_GRID_SIZE`, `MAX_AREA_PREFERENCES`, `DEFAULT_AREA_CLAIM_TTL_SECONDS`,
  `MIN_AREA_CLAIM_TTL_SECONDS`, `MAX_AREA_CLAIM_TTL_SECONDS`).

## [0.7.0]

Supported by the web clients and the iOS app version 1.1.

**Bots can interact in the chat and have message visibility controls.**
[Chat buttons and private messages](packages/bot-sdk/README.md#chat-buttons-and-visibility-restrictions) allow polls, or
games that show a secret word or role to one player only.
[Restricted layers](packages/bot-sdk/README.md#who-may-draw-and-edit) allow turns, where only the current player draws.
[Chat commands](packages/bot-sdk/README.md#chat-commands) make a bot's features easy to find, and
[privileged users](packages/bot-sdk/README.md#privileged-users) can get moderator-only controls. With animation groups,
a board can have several dice that roll natively separately.

### Server API

#### New

- **`chat.putMessage` edits.** `chat.putMessage` is the new name of `chat.addMessage`, which is still accepted as the
  same action. Reusing an existing `localId` edits that message instead of being dropped: its `text` and `buttons` are
  updated (omitting `buttons` removes them), while its visibility and reply target stay unchanged. Resending it with the
  same content is a no-op, so retries stay safe.
- **Restricted layers.** `drawRefs` and `modRefs` on `sp.putLayer` specify who besides the bot may draw on the layer
  (or move lines onto it) and who may change its frames in the UI, by user IDs as the bot gets them in triggers, at most
  `MAX_LAYER_REFS` (64) each. Every put sets both: without `drawRefs` (or with `null`), a layer is open to everyone,
  as before, and `[]` keeps it to the bot alone; without `modRefs`, only the bot changes it. Lines from anyone else on
  a restricted layer are not accepted.
  `modRefs` don't allow removing the layer (its last frame) or changing its animation mode.
- **Chat buttons.** `buttons` on `chat.putMessage` puts up to `MAX_CHAT_BUTTONS` (15) buttons under the message, and
  `chat.setButtons` replaces or removes the buttons of the bot's message with that `localId`. A press comes as
  `button.pressed`, with the button's current `payload`.
- **Chat commands.** `chat.setCommands` lists up to `MAX_CHAT_COMMANDS` (20) commands under the bot in the chat's
  bot menu, so people don't have to remember what to type. A command without `text` is an action, pressed like a chat
  button: it comes as `button.pressed` with `source: {chatCommands: {}}` and the command's `payload`, and posts nothing.
  A command with `text` puts it into the input after a mention of the bot, where `‹placeholders›` are selected one by
  one with Tab. `visibleToPrivileged` lists a command only for privileged users. The list belongs to the chat, so
  clearing the canvas keeps it. `sp.resync` is also sent to bots with chat commands so they can re-register them.
- **Visibility restrictions.** Optional `visibleTo` on `chat.putMessage` restricts who can see the message, using
  recipient keys:
  `chat.addressed` and `button.pressed` contain a `recipientKey` for the user who triggered them, valid for 8 hours
  (`RECIPIENT_KEY_TTL_SECONDS`) in that room. They see a badge meaning that it's visible only to them. An expired
  key is ignored without an error: if it was the only one, no one sees the message. A key that isn't the bot's own for
  the room rejects the whole answer (400 for a standalone request).
- **`sp.clear`** clears the canvas if it's still on `session`, given the bot has the clearing permission and the
  clearing timer allows it. It's applied after the request's drawing.
- **`source` on `button.pressed`:** where the button was, `{participantMenu: {}}` or `{chatMsg: {messageId, localId}}`.
- **Privileged users.** `chat.addressed` and `button.pressed` contain `privileged: true` when the user has the new
  "Bots: privileged user" room permission. Your bot decides what it allows them. `visibleToPrivileged` on `chat.putMessage`
  shows the message to them (with the badge), in addition to anyone in `visibleTo`, and on a chat button shows that
  button only to them.
- **Animation groups for `roll` and `random` layers.** Each `roll` or `random` layer belongs to an animation group
  (`animationGroup` on `sp.layer`). Layers in the same group and mode stay in sync, while separate groups roll or pick
  random frames independently:
    - `playhead` on `sp.layer` is now also included for `roll` layers, holding the layer's current rolled position in
      `[0, 1)`. `/roll` rolls all groups; `/roll <layer>` rolls only that layer's group.
    - `animationGroup` and `animationGroupLocalId` on `sp.putLayer` (mutually exclusive): pass `animationGroupLocalId`
      (`1..MAX_LOCAL_ID`) to group your bot's own layers of the same mode without fetching server IDs, or a global
      `animationGroup` ID to join an existing group (`0` starts a new group). If neither is set, a new layer starts its
      own group and an existing layer keeps its current one.
    - `animationGroupLocalId` on `sp.layer`: returned on your bot's own layers that have a local group ID.

#### Changed

- **A deleted chat message's `localId` stays taken** until the message would have expired, so putting it again doesn't
  bring the message back. Before, it was posted again.

### SDK

#### Added

- **Restricted layers:** `PutLayerPayload.drawRefs` and `PutLayerPayload.modRefs`, validated locally, and
  `MAX_LAYER_REFS`.
- **Chat buttons:** `PutMessagePayload.buttons`, `PutMessagePayload.visibleTo`, `SetButtonsAction`, `ChatButton`,
  `ButtonSource`, `ButtonPressedTrigger.source`.
- **Recipient keys:** `ChatTriggerBase.recipientKey`, `ButtonPressedTrigger.recipientKey` (required) and `RECIPIENT_KEY_TTL_SECONDS`.
- **`chat.putMessage`:** `PutMessageAction` and `PutMessagePayload`. `AddMessageAction` and `AddMessagePayload` are
  deprecated.
- **Privileged users:** `ChatTriggerBase.privileged`, `ButtonPressedTrigger.privileged`,
  `PutMessagePayload.visibleToPrivileged`, and `ChatButton.visibleToPrivileged`.
- **Animation groups:** `PutLayerPayload.animationGroup`, `PutLayerPayload.animationGroupLocalId`,
  `ScratchpadLayerMessage.animationGroup`, `ScratchpadLayerMessage.animationGroupLocalId`,
  `ScratchpadLayer.animationGroup`, and `ScratchpadLayer.animationGroupLocalId`, validated locally in `PutLayerAction`.

#### Changed

- **`ButtonPressedTrigger.source` is required:** a `button.pressed` from a server without it fails validation.
- **`ScratchpadState.visibleFrameId`** now uses each `roll` layer's own `playhead` (falling back to `state.roll` for
  older state exports).

## [0.6.0]

Supported by the web clients and the iOS app version 1.1.

More interaction capabilities with [memory](packages/bot-sdk/README.md#memory), [menus](packages/bot-sdk/README.md#menus), and [manual layers](packages/bot-sdk/README.md#layers-and-frames).

### Server API

#### New

- **Trigger context.** Every trigger from a room has the canvas `spSession`, the bot's `spMemory` of it, a `triggerId`
  that stays the same across attempts, and the `attempt` number. As a part of optimistic concurrency described below,
  a trigger comes at most three times.
- **Memory.** `sp.setMemory` replaces what the bot remembers about the canvas: any JSON, up to `MAX_MEMORY_BYTES`
  (8 KiB), private to the bot, `null` to drop it. Answers use optimistic concurrency: an answer that writes the
  memory applies only if the memory hasn't changed since the version provided by trigger, on the same canvas; otherwise
  none of the answers are applied, including chat messages, and the trigger comes again with the new memory, so two
  votes made by 2 people simultaneously are counted both. Answers that don't write memory always apply unconditionally,
  as before.
    - **Concurrency on standalone requests:** When sending actions via `POST /api/v0/room/{room}/actions`, include the
      `rev` read from `sp.memory` to get the same optimistic concurrency check. If the memory has changed since that
      revision, none of the actions in the request are applied and the API returns `409 Conflict` with the current
      `spSession`, `spMemory` and `rev`. Omit `rev` to overwrite unconditionally. Because revisions reset on a new drawing session,
      pair `rev` with `sp.checkSession` on standalone requests.
    - **Reading memory:** Fetching the scratchpad state (`GET /api/v0/room/{room}/scratchpad/state`) includes the bot's
      own memory as an `sp.memory` message with `memory` (omitted if dropped) and `rev` (incremented on every change),
      once the bot has written memory in that session. Other bots' memories are never exposed.
    - **Session lifecycle:** Memory is scoped to the drawing session — clearing the canvas drops it, and restoring a
      drawing brings it back.
- **`manual` animation mode.** Adds `"manual"` to `animationMode`. A `manual` layer displays a single frame determined
  by its own `playhead` (`frames[Math.floor(playhead * frames.length)]`), shown eventually identically to all viewers.
  Only the layer's owner can change its playhead.
    - `sp.setPlayhead` — changes which frame a `manual` layer displays. Specify the layer with exactly one of
      `layerLocalId` or `layerId`, and select the frame with exactly one of:
        - `frameLocalId`: one of the bot's own frames on that layer.
        - `playhead`: a number in `[0, 1)`, so `Math.random()` picks a random frame without needing to know the frame
          count.
    - `playhead` on `sp.putLayer` — optional playhead (`[0, 1)`) for `manual` layers. If omitted, a new layer starts on
      its first frame and an existing layer keeps its current playhead.
    - `playhead` on `sp.layer` — included in state messages for `manual` layers.
- **Menus.** `sp.setMenu` replaces the bot's interactive canvas menu with up to `MAX_MENU_BUTTONS` (20) buttons (an
  empty list removes the menu). Users open the menu from the bot's entry in the drawing's participant list.
    - **Buttons:** Each button has a unique `id` (1–32 letters, digits, `-`, `_`, or `.`), a `label` (single line, up
      to 40 characters), an optional hover `desc` (up to 100 characters), and an optional `payload` (any JSON up to
      `MAX_MENU_PAYLOAD_BYTES`, 1 KiB). The `payload` is opaque and tamper-proof on the client side — users cannot read
      or modify it — and is returned to the bot when the button is pressed.
    - **Session lifecycle:** Like memory, the menu belongs to the drawing session — clearing the canvas removes it, and
      restoring a drawing from the gallery brings it back.
- **New triggers:**
    - `button.pressed` — fired when a user clicks a button in the bot's menu. Includes the user's `username` and
      `userId`, the clicked `buttonId`, and its `payload` (if present). The `payload` is the one attached to the button
      when the user clicked it, even if the bot has since updated that button — allowing the bot to detect stale
      presses against its current `spMemory`. Clicking a button that the bot has already removed does nothing.
    - `sp.resync` — fired when the canvas is replaced by another and the bot has a menu or memory on either: cleared (an
      empty canvas), restored (a gallery drawing, with the menu and memory it was saved with), or restarted (the
      canvas's own backup after a server restart, possibly a few minutes old), given as `reason`. The context is the
      new canvas, so the bot sets its menu from its `spMemory` the same way in all three cases; handling the common clear
      covers the rare two.

### SDK

#### Added

- **New trigger handlers and types:** `bot.on("button.pressed", ...)`,`bot.on("sp.resync", ...)`, plus `TriggerContext`
  shared by room triggers.
- **New actions in `Action`:** `SetMemoryAction`, `SetMenuAction` (with `MenuButton`), and `SetPlayheadAction`, all
  validated locally like existing actions.
- **Scratchpad memory:** `ScratchpadState.memory` and `ScratchpadState.memoryRev` (populated from
  `ScratchpadMemoryMessage` and reset when a new session starts).
- **Manual layers:** `"manual"` in `AnimationMode`, `ScratchpadLayer.playhead`, and `ScratchpadState.visibleFrameId`
  support for `manual` layers.
- **Constants and helper types:** `MAX_MEMORY_BYTES`, `MAX_MENU_BUTTONS`, `MAX_MENU_PAYLOAD_BYTES`, and `Json`.

## [0.5.0]

Supported by the web clients and the iOS app version 1.0.

**Bots can draw.** A bot can draw lines on any layer, create its own layers, animate them with frames, and
replace or remove what it has drawn. Everything is identified by the bot's own local IDs, so drawing is currently fully
fire-and-forget. See [Drawing](packages/bot-sdk/README.md#drawing) for the guide.

### Server API

#### Breaking

- **`sp.layer` now sends animations.** `frames` is the layer's frame program, one frame ID per tick (repeated
  frames appear several times), and the state contains the objects of all these frames. Before, it was a single frame:
  the first one, or the rolled one for layers in Roll mode, which is now `frames[Math.floor(roll * frames.length)]`.

#### New

- **Animations in the state:**
    - `animationMode` on `sp.layer`: `sequential`, `random`, or `roll`.
    - `sp.roll`, the room's last dice roll, which picks the frames of `roll` layers. It comes after `sp.layerOrder`.

- **Drawing actions**, accepted by `POST /api/v0/room/{room}/actions` and in hook responses:
    - `sp.putObject` — draws a `line.floats` object (the same fields as `sp.object`: `objectType`, `rgba`, `lineWidth`,
      `points`) on top of a frame, or replaces the bot's object with the same `localId`. A replacement keeps its place
      under the same `objectId`; onto another frame, it is drawn there as a new object.
    - `sp.removeObject` — removes the bot's object by its `localId`.
    - `sp.putLayer` — creates the bot's layer with the frame program given in `frameLocalIds`, or replaces the program
      of an existing one. New frame local IDs create frames, repeated ones repeat frames, and frames left out are
      removed
      with their objects. A new layer goes at the `position` given (`top`, `bottom`, or `above` or `below` a given
      layer),
      or on top; an existing one keeps its place.
      A frame local ID belongs to a single layer of the bot: giving one of the other layers skips the action.
      `animationMode` sets how the layer plays: `sequential` (the default for a new layer), `random`, or `roll`.
    - `sp.removeLayer` — removes the bot's layer with its frames and objects.
    - `sp.checkSession` — cancels the request's whole drawing, silently, unless the room is still on the given
      `currentSession`, e.g., after a canvas clear. It must come before the other `sp.*` actions.
- **Atomic requests:** a request's drawing actions are applied together, in order, with nothing else in between, so
  they all apply to the same drawing session.
- **Local IDs identify the whole drawing.** They are required on all drawing actions (from 1 to `MAX_LOCAL_ID`),
  scoped by the bot and the drawing session.
    - A frame to draw on is either `frameLocalId`, the bot's own ID for it, or `frameId`, its global ID: `0` and `1` for
      the default layers' frames, or any other layer's frame, as people can.
    - A layer to put a new one `above` or `below` is either `layerId`, the global ID of any layer, or `layerLocalId` for
      the bot's own one.
    - Global IDs name anything in the room; only the bot's own things can be changed or removed.
- **Missing targets are skipped.** Removing something that doesn't exist, or drawing on a frame of a removed layer,
  does nothing, and the rest of the actions still apply.
- **Permissions:** drawing requires the drawing permission in the room, and filled polygons (`lineWidth` 0) or lines
  wider than 2.5 require the fill tool permission. Without them, the request fails with `403` before anything is drawn.
- **No inactivity reset:** bot drawing doesn't keep a room active, so a bot can't keep a room from being cleared for
  inactivity.
- **Limits:** `lineWidth` from 0 to 100, from 1 to 2000 points per object, and up to 256 entries in `frameLocalIds`.
  A request or hook response has at most `MAX_ACTIONS` (5000) actions and `MAX_PAYLOAD_BYTES` (4 MB) of JSON, checked
  by the SDK before sending.
- **AI bots** (see [AI bots](packages/bot-sdk/README.md#ai-bots)), marked as such by the platform:
    - On the canvas, an AI bot's name in the drawing's participant list ends with `[AI]`. Chat keeps the plain name.
    - Talking to AI bots is a new room permission, granted to everyone by default. Users who lose it to a "No AI Bots"
      ban don't trigger AI bots: their messages addressed to them send no `chat.addressed` hook.
- **Own local IDs in the state:** `sp.layer` contains the bot's `localId` and `frameIdsByLocalId` (its frame local
  IDs to the global ones in `frames`) for its own layers, and `sp.object` its `localId` for its own objects. Other
  bots' local IDs are never shown.

### SDK

#### Added

- Drawing actions in `Action`: `PutObjectAction`, `RemoveObjectAction`, `PutLayerAction`, and `RemoveLayerAction`,
  with `PutObjectPayload`, `PutLayerPayload`, and `LayerPosition`. They are validated locally like chat actions.
- `FOREGROUND_LAYER_ID` and `BACKGROUND_LAYER_ID`, the fixed IDs of the default layers, and
  `FOREGROUND_FRAME_ID` and `BACKGROUND_FRAME_ID`, the fixed IDs of their frames.
- `MAX_ACTIONS` and `MAX_PAYLOAD_BYTES`.
- `ScratchpadState.ownLayers` and `ScratchpadState.ownObjects`: the bot's own layers and objects keyed by their local
  IDs, so a restarted bot can find what it has drawn.
- `localId` and `frameIdsByLocalId` on `ScratchpadLayer`, and `localId` on `ScratchpadObject`.
- `CheckSessionAction`.
- `ScratchpadState.ownFrames`: the bot's own frames keyed by their local IDs.
- Animations: `animationMode` on `ScratchpadLayer` (`AnimationMode`), `ScratchpadState.roll` (from
  `ScratchpadRollMessage`), `ScratchpadState.visibleFrameId`, which picks the frame viewers see on a layer at a given
  time, using the new `animationTickMs` of `ScratchpadSessionMetaMessage` (125 ms, or 250 ms for older drawings).
- `ScratchpadLayerMessage`, `ScratchpadObjectMessage`, `ScratchpadObjectPayload`, and
  `ScratchpadObjectPayloadLineFloats` are now exported from `@scribble-pub/bot-sdk` as well.

## [0.4.0]

A massive breaking update. Once the server API is upgraded to 0.4.0, the old bots stop working. Read below for details.

**Room reads are now per-app.** The single `GET /api/v0/room/{room}/state` endpoint is replaced by individual endpoints
for scratchpad and (later) chat. Internally, the apps barely share anything, so having a single endpoint can create an
illusion of having a single, strictly synchronized, room state, which is not true.

**Chat replies are supported.**

- **Bots can reply:** Bots can now reply directly to specific messages in the room.
- **Quotes:** When replying, you can optionally quote a specific fragment of the parent message. Quote offsets use
  **rune indices** (Unicode code points, not UTF-16). Use the SDK's `quoteRange` and `sliceRunes` helpers to handle this
  safely.
- **Bots hear replies:** Bots are now officially triggered when users reply to their messages. The payload includes the
  `messageId` and `localId` of the replied-to message, plus the full text of both.
- **Third-party context:** If a user tags your bot while replying to somebody else, your bot receives the IDs and text
  of that third-party message too.

### Server API

#### Breaking

- **`chat.mention` replaced by `chat.addressed`:** A single trigger handles any message addressed to the bot (tags,
  replies, or both).
    - Use `replyTo` to identify replies.
    - As before, the platform does not strip tags from `text`.
    - **Only opening tags address a bot:** a tag anywhere else in the message is ordinary text.
    - **Tags win over replies:** a reply addresses a bot only when the message opens with no bot tag, so replying to one
      bot while opening with another's tag reaches the tagged one alone.
    - **Bots never trigger bots:** messages posted by bots emit no hooks, and a bot never triggers itself.
    - **Bots on 0.3.0 will stop responding** until upgraded, because they drop unknown triggers.
- **Legacy `trigger` discriminant removed:** The discriminant is now strictly `type` (matching `Action.type`). The old
  `trigger.trigger` spelling is completely gone.
- **Unprefixed `addMessage` action removed:** Only `chat.addMessage` is accepted. The unprefixed spelling deprecated in
  0.3.0 is no longer parsed, and `LegacyAddMessageAction` is gone from the types.

#### Deprecated

- `GET /api/v0/room/{room}/state` is replaced by `GET /api/v0/room/{room}/scratchpad/state`.
- `GET /api/v0/room/{room}/preview` is replaced by `GET /api/v0/room/{room}/scratchpad/preview`.
    - The endpoint responses remain unchanged.
    - **The old paths will keep working until 0.5.0.**

#### New

- `GET /api/v0/room/{room}/scratchpad/state` — the scratchpad state as the `sp.*` events that (re)build it. The same
  body as the endpoint it replaces.
- `GET /api/v0/room/{room}/scratchpad/preview` — the scratchpad canvas as a PNG at a 0.6px scale, with the same
  `Last-Modified` / `If-Modified-Since` handling as before.
- **`userId` on chat triggers:** Every chat hook now identifies its author with a stable `userId`, alongside the display
  `username`.
    - **Stable identity:** The username can change, but the ID does not. Key your per-user storage on the `userId`.
    - **Author types:** The first letter indicates the author type: `u` (registered user), `g` (guest), or `b` (bot).
      Treat the ID as a single string, and expect new prefix letters in the future.
    - **Guest sessions:** A guest's identity (`g...`) is tied to their browser session. If their session expires or they
      clear their cookies, they will return under a new guest ID.
    - **Replies:** Also present on `replyTo` as the author of the parent message, next to its `username`.
- **`messageId` on chat triggers:** Every chat hook now includes a `messageId`.
    - IDs are strictly monotonic, unique per room, and never reused. Sort by ID for chronological order.
    - IDs serve as the event counter, so they skip over non-message activity, deletions, and hidden messages. Do not use
      IDs to count messages.
- **`replyToMessageId` on chat triggers:** Present whenever the message is a reply, whatever became of its target. Use
  it to answer into the same thread.
- **`replyTo` on chat triggers:** Provides the message being replied to (whether it targets your bot or someone else),
  and only while that message is still live.
    - Includes `messageId`, the author's `username` and `userId`, and the full `text`, plus `quoteStart`/`quoteText` if
      a
      fragment was quoted.
    - Includes `localId` if your bot posted the message, allowing you to instantly recognize replies to yourself and
      look
      them up in a database.
    - **Absent for a deleted, hidden, or expired target**, leaving `replyToMessageId` on its own. Its presence therefore
      tells you the target is still readable, and that everything it knows arrived with it.
- **`replyTo` on `chat.addMessage`:** Makes your outbound message a reply.
    - Provide either the target's `messageId` (it may also be your own message's public ID) or your own `localId` (not
      both).
    - Optionally include `quoteStart` and `quoteLength` (in runes) to quote a fragment. The platform extracts the quote
      directly from the source message, ensuring it stays stable even if the original changes.
- **`localId` on `chat.addMessage`:** An optional non-zero ID limited by `Number.MAX_SAFE_INTEGER` you can assign to
  your outbound messages.
    - **Identifies replies:** It comes back as `replyTo.localId` when someone replies to your message.
    - **Idempotency:** Re-sending an identical `localId` is safely ignored as a duplicate instead of posting a second
      message.

### SDK

#### Breaking

- **`Trigger` types are refactored for strict typing and better separation.**
    - Common base fields (`type`, `room`, `timestamp`, `directUrl`) remain on `TriggerBase`.
    - Message-specific fields (`text`, `username`) are moved to `ChatTriggerBase`.
    - `Trigger` is now a strict union of supported types. Switching on `trigger.type` exhaustively makes the `default`
      branch `never`.
- **Event handlers receive the `trigger` directly** instead of the full request object (e.g.,
  `bot.on("hook", (trigger) => ...)`).

- **Unsupported trigger types are safely dropped.** They are acknowledged with a `200` response and will only trigger
  the `"unsupported"` handler, if registered. Upgrading the SDK is required to support new trigger types.

#### Removed

Since this is a massive breaking update where bots have to upgrade for `chat.addressed` without any backwards
compatibility layers,
we decided just to drop other things that would otherwise be just deprecated.

- `bot.getRoomStateMessages(room, options?)` → `bot.getScratchpadStateMessages(room, options?)`.
- `bot.getRoomState(room)` → `bot.getScratchpadState(room)`, which returns a `ScratchpadState` rather than a `RoomState`
  wrapping it, so the `state.scratchpad.` prefix is gone.
- `bot.getRoomPreviewImage(room, options?)` → `bot.getScratchpadPreviewImage(room, options?)`.
- `RoomStateResponse` → `ScratchpadStateResponse`, `GetRoomStateMessagesOptions` → `GetScratchpadStateOptions`,
  `GetRoomPreviewOptions` → `GetScratchpadPreviewOptions`, `RoomPreviewImage` → `ScratchpadPreviewImage`.
- `ScribblePubClient.getRoomState` → `ScribblePubClient.getScratchpadState`, `ScribblePubClient.getRoomPreview` →
  `ScribblePubClient.getScratchpadPreview`.
- `LegacyAddMessageAction`, along with acceptance of the unprefixed `addMessage` spelling.

#### Added

- **New methods for Scratchpad data**:
    - `bot.getScratchpadStateMessages()` fetches the raw `ScratchpadMessage` list.
    - `bot.getScratchpadState()` fetches the reduced `ScratchpadState`. (You can also reduce an existing list with
      `ScratchpadState.fromMessages()`).
    - `bot.getScratchpadPreviewImage()` returns a `{ image, lastModified }` object, or `null` if unmodified.
- **Specific event handlers**: Listen for specific trigger types directly (e.g., `bot.on("chat.addressed", ...)`).
    - The handler receives a strictly typed `trigger`.
    - `"hook"` now acts as a catch-all for unclaimed triggers.
    - At most one handler runs per hook. Unclaimed hooks are safely acknowledged with `200` (a `501` now strictly means
      _no_ handlers are registered on the bot).
- **`bot.on("unsupported")` event**: Handle triggers unknown to this SDK version. Receives the base fields
  (`TriggerBase`) and can return actions.
- **`bot.on("chat.addressed")`**: Replaces the legacy `chat.mention` handler. It receives a `ChatAddressedTrigger`
  (which replaces `ChatMentionTrigger`).
- **`ChatTriggerBase` now includes `messageId`:** Exposed on all chat triggers by the SDK.
- **`Trigger.type`**: Renamed from `Trigger.trigger` (which remains populated for backwards compatibility, but will be
  removed at some point).
- **Rune offset helpers**: `quoteRange`, `sliceRunes`, `runeLength`, `toRuneOffset`, and `toUtf16Offset`.
    - These are the official, supported way to build and read quotes. They safely handle the UTF-16 astral character
      math
      that breaks native JavaScript `indexOf` and `length`.
- **New exported types and constants**:
    - `Handler`, `SupportedTriggerType` (and `SUPPORTED_TRIGGER_TYPES`).
    - `ChatAddressedTrigger` (replacing `ChatMentionTrigger`), `RepliedMessage`, and `OutboundReplyTarget`.
    - `MAX_LOCAL_ID` (values above this are proactively rejected locally because they cannot survive a JSON round trip
      in
      JS).
    - New Scratchpad options and response types.

#### Fixed

- **Parsers now fully support forward compatibility:**
    - Unsupported trigger types no longer throw `400` errors. They safely parse into their base fields and are
      acknowledged.
    - Zod schemas are now `loose` rather than stripping unknown fields. This fixes a bug where payload-specific fields
      (like `text`) were incorrectly stripped before reaching their specific schema.
- **Improved validation errors**: Malformed payloads for supported triggers (e.g. missing `text`) now correctly report
  the missing field instead of silently falling back as unsupported.

#### Notes

- **`RoomState` is not deprecated.** It remains for a convenient way to hold the entire room state in a single value.

## [0.3.0] - 2026-08-20

**Package split**: The package is split into two: `@scribble-pub/api` and `@scribble-pub/bot-sdk`.

- `@scribble-pub/api` defines the protocol itself: messages, their Zod parsers, and the signature. It also includes
  `ScribblePubClient`, a thin one-method-per-endpoint HTTP client returning raw responses.
- `@scribble-pub/bot-sdk` is the reference implementation of how this protocol should be used, how the canvas state is
  built from the messages, edge cases, room host server caching, etc.

### Server API

#### Breaking

No breaking changes.

#### Deprecated

- The action format is changed to reflect the target app name: `chat.addMessage` replaces `addMessage`. The unprefixed
  spelling is still accepted, but deprecated, and is going to be removed before 1.0.

#### New

New endpoints:

- `GET /api/v0/room/{room}/state` — returns `{"messages": [...]}`, the events that define the room state. Currently,
  only the static snapshot is provided: one frame per layer. Full animation timelines will be available later. The
  message types are `sp.sessionMeta`, `sp.layer`, `sp.layerOrder`, `sp.object`, and `sp.lastEventId`. Checl
  [API schemas](packages/api/src/schemas.ts) for details.
- `GET /api/v0/room/{room}/preview` — the room canvas as a PNG, at a 0.6px scale (which is currently always 600 × 420
  px), the same image the big room list shows. `Last-Modified` can be passed to `If-Modified-Since`, so that a
  `304 Not modified` and no body are returned if it hasn't changed since.
- `GET /api/v0/logo` — the site logo in PNG, drawn by the community pixel by pixel, with the letters carved in.
  `?theme=dark` paints the letter borders white instead of black. Pass the returned `ETag` back as `If-None-Match` to
  receive `304 Not modified` same way as with the room preview. The logo is global-scoped, doesn't require providing a
  room name and having any permissions.

### SDK

#### Breaking

No breaking changes. `@scribble-pub/bot-sdk` keeps exporting everything it exported before.

#### Deprecated

- SDK users should respect the underlying API change mentioned above: `chat.addMessage` replaces `addMessage`.

#### Added

- `bot.getRoomStateMessages(room)` — fetches the room state as the raw `RoomMessage` list.
- `bot.getRoomState(room)` — the same, reduced into a `RoomState`. Reducing a message list you already have is
  `RoomState.fromMessages(messages)`. Today it holds a single app, `state.scratchpad`. **The state is mutable**: a room
  can contain tens of thousands of objects, and cloning it on every event would cost far more than it gives. From the
  outside it is read-only, exposed as `ReadonlyMap`s and readonly arrays.
- `state.applyMessage(msg)` and `state.applyMessages(messages)` — feed later messages into a state you already hold,
  instead of fetching it again.
- `bot.getRoomPreviewImage(room, options?)` — returns a `RoomPreviewImage`, `{ image, lastModified }`, or `null` when
  the preview was not modified. `lastModified` goes back as `options.ifModifiedSince` on the next call.
- `bot.getLogoImage(options?)` — returns a `LogoImage`, `{ image, etag }`, or `null` when the logo was not modified.
  `etag` goes back as `options.ifNoneMatch` on the next call. `options.theme` defines the border color.
- `rgbaToHex` and `rgbaToComponents`, for turning a packed color into a canonical form.
- **Hook handlers may be asynchronous again.** `bot.on("hook", …)` accepts a promise once more, so a short await — such
  as registering the hook in a database — can happen inline. The 10-second deadline is unchanged, so anything slower
  should still use `sendActions`.

## [0.2.0] - 2026-08-14

### Server API

#### Breaking

No breaking changes.

#### New

New endpoints:

- `POST /api/v0/bot/webhook/register` — takes `{"url": "https://…"}` and replaces the URL the platform sends hooks to.
  Authenticated with the bot token as a bearer credential.
- `POST /api/v0/room/{room}/actions` — executes given `{"actions": [...]}` (same format as the response body), and runs
  those actions in the room. Error codes:
    - `403` when the bot doesn't have permission to execute given actions.
    - `404` when the room does not exist or is not accessible at all.

Also:

- Rooms are served by regional instances, such as `https://eu.scribble.pub` and `https://ap.scribble.pub`. A request to
  an instance that does not host the room is answered with a `307` to the one that does. It includes a short-lived
  credential in the redirect link, so a client that simply follows redirects needs no extra work on e.g., preventing
  Authorization token stripping. Although general `https://scribble.pub/api` requests are supported, it's recommended to
  cache redirect base URLs to speed up next requests.
- Hook payloads now contain the room's regional URL in `trigger.directUrl`, which lets a client save it into its cache
  and skip the future the redirects.
- Errors include a JSON body, `{"error": "Room is not found"}`.

### SDK

#### Breaking

- **Hook handlers are now synchronous.** `bot.on("hook", …)` accepts `(request: HookRequest) => Action[] | undefined`;
  promises are no longer allowed, so a hook is always answered on the spot and results can never arrive late. Existing
  `async` handlers must drop the `async` keyword and move any asynchronous work to `sendActions`.
- **Local validation failures now throw `ScribblePubValidationError`** instead of a plain `Error`. Code matching on the
  message still works, since the messages are unchanged.

#### Added

- `bot.registerWebhook(url)` — points the platform at this bot's webhook endpoint via
  `POST /api/v0/bot/webhook/register`.
- `Trigger` now has `directUrl` field, containing the regional instance that serves the room.
- `bot.sendActions(room, actions)` — sends actions to the specified room, using the same body as the hook response.
- Room-to-instance routing: `sendActions` remembers which regional instance serves each room, using `Trigger.directUrl`
  and the platform's redirects, so repeat calls go straight to the right instance.
- `ScribblePubApiError`, containing the HTTP `status` and the error message returned by the API in `body`.
- `ScribblePubValidationError`, thrown by `registerWebhook` and `sendActions` when their arguments fail validation
  locally.
- `BotConfig.baseUrl`, for pointing the SDK at custom instances. Setting it also drops the built-in room-to-instance
  table, which names production origins — without that, a locally pointed bot would reach past its own instance into
  production for any room listed there.
- `ErrorResponse`, the `{ "error": string }` body the API returns with a non-2xx status.
- `packages/bot-sdk/src/schemas.ts` now holds nothing but the wire types, so it now better serves as the Server API
  definition  
  and can be read by human, script, or an agent. Zod and the parsers moved to
  `packages/bot-sdk/src/internal/validation.ts`, with `ValidationError` still exported from the package root.

## [0.1.0]

- Initial release.

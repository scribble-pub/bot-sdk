---
name: scribble-pub-bot
description: Build and harden scribble.pub bots with @scribble-pub/bot-sdk — covers hooks, canvas drawing, localId-first updates, canvas area claiming (gentleman's agreement), sp.setMemory optimistic concurrency, memoryRev, sp.resync, restart & gallery-revert recovery, chat commands/buttons, and validation pitfalls.
---

# Building Resilient scribble.pub Bots (`@scribble-pub/bot-sdk`)

Use this checklist when designing, implementing, or debugging a bot on [scribble.pub](https://scribble.pub).

## 1. Hooks, Deadlines & Trigger Deduplication

- **10-second webhook deadline**: Return quickly from `bot.on(...)`. For slow work (LLM calls, rendering), return an immediate ack (e.g. `chat.putMessage` with a `localId`) and deliver results later via `bot.sendActions(room, actions)`.
- **Deduplicate on `(triggerId, attempt)`, NEVER on `triggerId` or `messageId` alone**:
  - Hook timeouts are *not* retried.
  - The *only* retries are optimistic-concurrency retries when a hook answer writes `sp.setMemory` and conflicts with a concurrent write. Those retries resend the **same `triggerId` (and `messageId`)** with `attempt: 2` or `3` and the updated `trigger.spMemory`.
  - Deduplicating on `triggerId` alone silently drops retries.
- **Chat addressing**: Only an opening `@Bot` tag or a reply to the bot's own message triggers `chat.addressed`. Bots never trigger themselves or other bots.
- **Button sources**: `button.pressed` fires for participant menu (`source.participantMenu`), chat message buttons (`source.chatMsg`), and chat command actions (`source.chatCommands`).
- **Privileged users**: `trigger.privileged === true` is evaluated per trigger; never cache it permanently.
- **User IDs**: Key per-user storage on `userId` (case-sensitive, arbitrary length, prefix `u`/`g`/`b`), never `username`.
- **Who sees a button**: `showTo` on menu buttons, chat buttons and commands (`playing`, `playingElsewhere`, `notPlaying`, `privileged`), e.g. Join for `notPlaying`, Leave for the first two. The server refuses other presses. Release the grant of anyone you turn away, or they stay "playing". Except for `privileged`, the buttons are still sent to the clients and are filtered there.
- **Private messages**: `visibleTo` takes the `recipientKey` of a trigger the person started, not `userId`. Keys last 8 hours; to reach someone later, ask publicly with a button and send the "private" message in the answer to the press.

## 2. State Persistence, Restarts & Gallery Reverts ("Don't Forget")

Menus and `sp.setMemory` belong to the drawing session (`spSession`). Chat commands belong to the chat, though a server restart can roll them back too.

### Stateless bots (state fits in ≤ 8 KiB JSON)
- Store all canvas state in `sp.setMemory` (`MAX_MEMORY_BYTES = 8192`).
- Every trigger brings it back in `trigger.spMemory`.
- Handle `sp.resync` (`cleared`, `restored`, `restarted`) by rebuilding `sp.setMenu` (with its `hotspot`, if you use one) and `chat.setCommands` from `trigger.spMemory`.

### Stateful bots (bot keeps its own SQLite/Postgres/cache alongside `sp.setMemory`)
Never rely on `(room, spSession)` alone in your DB:
1. **Gallery revert starts a NEW `spSession`** while restoring your previous layers, frames, objects (with their original `localId`s!), menu, and `spMemory`.
   - Store a snapshot ID (`sid`) and — when possible — compact/deflated state inside `sp.setMemory`.
   - Keep versioned snapshots keyed by `sid` in your DB (including slot-to-`localId` maps if you diff strokes in place) so a gallery revert into a new `spSession` (or even another room) restores exact internal state.
2. **Server restart can keep the SAME `spSession`** while rolling the canvas, layers, and `spMemory` back to a backup from a few minutes earlier.
   - If `trigger.spMemory` disagrees with your DB for the same `spSession`, verify against `await bot.getScratchpadState(room)` and roll your DB back to match the canvas.
3. **Bot restart (including wiped/empty DB or missed `sp.resync`)**:
   - On startup, iterate known rooms, fetch `await bot.getScratchpadState(room)`, sync from `state.memory` + `state.ownLayers` + `state.ownObjects`, and re-send `chat.setCommands` (and `sp.checkSession` + `sp.setMenu` if active).
   - On *every* incoming trigger (`chat.addressed`, `button.pressed`, `sp.resync`), lazily sync when `(room, spSession)` is missing from DB or `trigger.spMemory` differs from local state.
   - If the DB snapshot is missing (fresh/wiped DB), decode inline/compressed state from `spMemory` and inspect `state.ownLayers` / `state.ownFrames` / `state.ownObjects` to detect live layers/dice and reconstruct `localId` ownership.
4. **DB mutation + optimistic-concurrency retry**:
   - If a hook handler mutates its local DB and returns `sp.setMemory`, and the platform rejects that answer on conflict, *nothing* in the hook answer applied on the platform. When `attempt: 2` arrives with the true `trigger.spMemory`, reconcile/roll back your DB to `trigger.spMemory` before re-applying.
5. **Avoid unnecessary `sp.setMemory` writes**:
   - Read-only actions (`help`, `status`, diagnostics) and no-op/playhead-only actions should omit `sp.setMemory` so they apply unconditionally without optimistic-concurrency contention.

## 3. Optimistic Concurrency: Hook Answers vs `sendActions`

- **Hook answers** (`return actions`): Do **not** need `sp.checkSession` or `SetMemoryAction.rev`. The platform automatically checks that the room is still on `trigger.spSession` and `trigger.spMemory`; on conflict, it discards the entire answer (chat included) and retries up to 3 times.
- **Standalone `bot.sendActions(room, actions)`**:
  - Always prefix drawing actions with `{ type: "sp.checkSession", session }` (must be the *first* `sp.*` action, except `sp.clear`).
  - `TriggerContext` does **not** include `memoryRev`. When you want optimistic concurrency on `sendActions` (e.g. multi-instance bots, or guarding long async work against a same-session server rollback), fetch `state = await bot.getScratchpadState(room)` and pass `{ type: "sp.setMemory", memory, rev: state.memoryRev }`.
  - On `409 Conflict` (`ScribblePubApiError` with `status === 409`), the response body includes the current `{ spSession, spMemory, rev }`; re-sync and retry.
  - Omit `rev` only when single-writer overwrite is intentional.
- **Multi-chunk `sendActions`** (when exceeding `MAX_ACTIONS = 5000` or `MAX_PAYLOAD_BYTES = 4 MiB`):
  - Put `sp.checkSession` at the start of every chunk containing `sp.*` actions.
  - Put `sp.setMemory` in the **last** chunk so a failed earlier chunk never advances memory ahead of the canvas.

## 4. Drawing, Local IDs, Quotes & Validation Gotchas

- **Prefer stored `localId`s over `getScratchpadState`**: `sp.putLayer`, `sp.removeLayer`, `sp.putObject`, `sp.removeObject`, `sp.setPlayhead`, and `sp.setView` all target your bot's own `localId` / `frameLocalId` directly (and `animationGroupLocalId` groups your layers without global IDs). **Do not call `bot.getScratchpadState(room)`** on every turn when you can track your own `localId`s in `spMemory` or your DB — reserve it for inspecting others' drawings, recovering after a bot restart/desync, or reading `state.memoryRev` for standalone `sendActions`.
- **Canvas area claiming (gentleman's agreement)**: Use `bot.claimArea(room, [AREAS.TOP_LEFT, AREAS.TOP_RIGHT, ...], { session: trigger.spSession })` + `areaToBounds(granted)` to avoid drawing over other cooperating bots on the `12×12` grid, and call `bot.releaseArea(room)` when done. It is **strictly advisory** (no server-side clipping; people and non-cooperating bots can still draw anywhere). Bookings belong to the drawing session (preserved across server restarts, cleared on clear/restore) and are automatically dropped on TTL expiry, failed webhook triggers, or draw-access revocation. Privileged users can inspect bookings in chat with `/areas`.

- **Strict JSON (`z.json()`)**: Strip `undefined` keys (e.g. `JSON.parse(JSON.stringify(obj))`) before placing objects into `sp.setMemory` or button `payload`; keys with value `undefined` fail SDK Zod validation.
- **Drawing permissions**: Filled polygons (`lineWidth: 0`) and `lineWidth > 2.5` require the room's fill permission (otherwise the entire request fails with `403`). Keep lines `<= 2.5` for universal compatibility.
- **Layer updates**: Every `sp.putLayer` overwrites `drawRefs` and `modRefs` (omitting `drawRefs` makes the layer public; `[]` locks it to your bot). `position` is only used when creating a new layer. Frame local IDs must be unique across all your bot's layers.
- **Chat message `localId`s**: Scoped to the room across canvas clears (~2 days TTL). Seed from a monotonic DB counter or `Date.now()` so restarts don't accidentally edit earlier messages.
- **Quotes use rune (code point) offsets, not UTF-16**: Always use `quoteRange`, `sliceRunes`, `runeLength`, `toRuneOffset`, `toUtf16Offset` from `@scribble-pub/bot-sdk`.
- **Forward compatibility**: Never use strict JSON schemas on incoming triggers or room messages — ignore unknown fields and handle `bot.on("unsupported", ...)`.

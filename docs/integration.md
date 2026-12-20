# Wiring it into SintaChat

This repo holds the guard's own code. SintaChat uses it in these places, one plan step at a time.

## Step 2: VPN flag

- **Scheduled worker** (the existing daily cron): `refreshLists(env.FREEDOMWALL_BUCKET)`.
  About 5 downloads and 1 R2 write a day.
- **On connect** (where `recordSessionDevice` runs today):
  `connectionCheck(request.cf, ip, await loadLists(bucket), guard.timeZone)`.
  The lists are read from R2 at most once an hour per isolate.
- **Stored** with the device row, so the panel reads it back in one query.
- Flags only. Nothing is blocked or limited because of them.

## Step 3: Device Check card

- **Browser:** send `await guardCodes()` as the `X-Guard` header (`lib/api.ts`) and the `guard`
  parameter on sockets (`lib/socket.ts`), next to today's `X-Device`.
- **Server:** `guardOf(request, url)` reads it; anything malformed is left empty.
- **Card:** `dangerLevel({ banned, connection, guard })`. It sorts the possible-evader list and
  never bans by itself. Admins and moderators only.

## Profanity filter

The same filter SintaChat runs today (`apps/server/src/lib/moderation/profanity.ts`), moved here
with its word list unchanged, so it can be kept and tested in one place.

- **Nicknames** (the matchmaker's `/nickname-check`, saving a profile):
  `screenNickname(this.ctx.storage, session, nickname)`. Every tier is refused with a warning and
  counts a strike; the third inside a day comes back with `suspend` (1 hour). Check `restricted`
  first, so someone already suspended is told so and nothing is counted. Usernames and typed
  interests use `profanityInNickname` alone, with no strike.
- **Chat room** (`do/conversation.ts`):
  `screenChatMessage(this.ctx.storage, session, text, "chatroom", { isAdmin })`. Low and Medium
  are blocked; High warns, and the third High in the conversation comes back with `suspend`
  (24 hours). Then `suspendForProfanity(env.DB, session, suspend.minutes, suspend.reason)` and
  end the conversation as `"suspended"`.
- **Table for 4** (`do/table.ts`): the same call with `"table"`. On `suspend`, suspend, push
  `restricted` to their sockets and free the seat.
- **Loudspeaker:** `profanityInAnnouncement`, the strictest reading, with no strike.
- Send the refusal back as the frame's ack (`ok`, `reason`, `tier`, `strikes`, `limit`,
  `suspended`, `error`), the shape the web app reads today; leave out `suspend`.
- Tallies stay in each Durable Object's storage; only a suspension writes to D1.

## Before launch

- The privacy policy describes the stable print, detail print, time zone and the private-window
  and automation hints. Prints stay one-way hashed and are pruned like today's codes.
- Step 1 is done and the collision count is acceptable before a stable-print match blocks.

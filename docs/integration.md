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

## Before launch

- The privacy policy describes the stable print, detail print, time zone and the private-window
  and automation hints. Prints stay one-way hashed and are pruned like today's codes.
- Step 1 is done and the collision count is acceptable before a stable-print match blocks.

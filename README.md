# sintachat-guard

SintaChat's moderation guard: device prints that hold in private windows, connection flags for
moderators, the Device Check card in the admin panel, and the profanity filter.

**Status:** step 1 of 7. The test kit and the first building blocks are here; nothing is wired into
SintaChat yet.

## What's here

| Path | What it is |
|---|---|
| `src/browser/` | The browser side: the readings, the **stable** and **detail** prints, and the private-window and automation hints. Sent as one `X-Guard` header. |
| `src/server/` | The Worker side: VPN, datacenter and Tor flags from Cloudflare's free `request.cf`, time zone vs. country, the `X-Guard` parser and the 0–5 danger level. |
| `src/server/profanity/` | The profanity filter: the three-tier word list, the message, nickname and announcement readings, and the strike rules for nicknames, the chat room and Table for 4. |
| `test-kit/` | The step 1 page: compare prints between a normal and a private window, or between two phones. Nothing is sent anywhere. |
| `docs/` | How to run step 1, and how SintaChat uses this code. |

## Rules it keeps

- **Cloudflare only.** No outside services and no paid APIs. The VPN and Tor lists are downloaded by
  the scheduled worker and kept in R2.
- **Flags inform, people decide.** A VPN, a datacenter, a private window or the danger level never
  bans or limits anyone by itself.
- **One-way codes.** Only hashed prints leave the browser, plus the time zone and two yes/no hints.
- **Words warn before they suspend.** A filtered message is blocked, never shown to anyone. Only
  repeated attempts suspend, and the filter never shortens a suspension or lifts a ban.
- **Low-end phones.** The readings run once per page load and leave nothing running.

## Working on it

```bash
npm install
npm run check   # type check and tests
npm run kit     # builds test-kit/dist
npm run zones   # rebuilds the time zone table from the IANA database
```

Lead: Miggy (@miggy1018). Contributors: @akiakyo, PixelDev-Vic.

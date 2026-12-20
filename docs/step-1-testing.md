# Step 1: the private-window and collision test

Two questions have to be answered before a stable-print match is allowed to block anyone:

1. **Does the stable print survive a private window?** On every browser people use SintaChat in.
2. **How often do different phones share one?** Every shared stable print is someone who could be
   blocked by another person's ban.

## Private windows (the test kit)

1. `npm run kit` builds `test-kit/dist`. It needs https to work, so it's served from Cloudflare as
   plain files (`npx wrangler deploy -c test-kit/wrangler.jsonc`, no Worker code, no cost).
2. On each phone, in each browser: open the kit, tap **Copy Result**, open the same link in a
   private window, paste, tap **Compare**.
3. Write down per browser: stable print Same or Changed, detail print Same or Changed, today's print
   Same or Changed, and the private-window guess.

Browsers to cover: Chrome, Safari, Firefox, Samsung Internet, Brave, and the Facebook and Instagram
in-app browsers.

| Browser | Phone | Stable | Detail | Today's | Private guess |
|---|---|---|---|---|---|
| | | | | | |

## Collisions

The kit answers this for the team's own phones: paste one phone's result into another's and the
stable print must say **Changed**. Same-model phones matter most (two Samsung A15s, two iPhone 13s).

That's a small sample. The real count comes from SintaChat itself: ship the stable print in
**record only** mode (stored next to `session_devices`, never checked against bans), then count
after a week:

```sql
-- stable prints shared by more than one browser token: possible collisions
SELECT stable, COUNT(DISTINCT token) AS tokens, COUNT(DISTINCT phone) AS phones
FROM session_devices
WHERE stable <> '' AND token <> ''
GROUP BY stable
HAVING tokens > 1
ORDER BY tokens DESC
LIMIT 50;
```

One person with several tokens (cleared data, private windows) shows as several tokens but one
`phone` code. Several `phone` codes on one stable print means different phones, a real collision.

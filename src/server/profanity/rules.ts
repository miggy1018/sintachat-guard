// What happens after the filter matches, in the three places SintaChat screens text:
//
//   Nicknames     a match at any tier is refused with a warning and counts a strike; the third
//                 strike within a day suspends the session for 1 hour.
//   Chat room     a matching message is blocked before it reaches anyone. Low and Medium only
//                 block; High warns, and the third High attempt in one conversation suspends the
//                 sender for 24 hours and ends the conversation.
//   Table for 4   the same rules as the chat room; the suspension also takes the person's seat.
//
// The strike tallies live in the caller's Durable Object storage (the matchmaker for nicknames,
// the conversation or table for messages), so a tally never costs a D1 write. Only the
// suspension itself is written to D1, by suspendForProfanity. Admins are never screened in chat.

import { profanityInMessage, profanityInNickname, type ProfanityTier } from "./filter";

/** Nicknames warn before they suspend (aky, 2026-10-13), High included. */
export const NICKNAME_STRIKES = 3;
export const NICKNAME_STRIKE_SUSPEND_MINUTES = 60;
export const NICKNAME_STRIKE_WINDOW_MS = 24 * 60 * 60_000;
/** The High-tier attempt in one conversation or table that suspends, and for how long. */
export const CHAT_HIGH_STRIKES = 3;
export const CHAT_HIGH_SUSPEND_MINUTES = 24 * 60;

/** The part of DurableObjectStorage the tallies use. */
export type StrikeStore = Pick<DurableObjectStorage, "get" | "put" | "delete">;

export type ChatPlace = "chatroom" | "table";

/** A suspension the caller should apply with suspendForProfanity. */
export type Suspension = { minutes: number; reason: string };

export type NicknameRefusal = {
  ok: false;
  reason: "nickname-warning" | "profanity";
  tier: ProfanityTier;
  strikes: number;
  limit: number;
  suspended: boolean;
  error: string;
  suspend?: Suspension;
};

export type ChatRefusal = {
  ok: false;
  reason: "profanity";
  tier: ProfanityTier;
  strikes?: number;
  suspended?: boolean;
  error: string;
  suspend?: Suspension;
};

const FAILED = "Your message failed. It contains inappropriate content/words.";

const SUSPEND_REASON: Record<ChatPlace, string> = {
  chatroom: "Used inappropriate words in a conversation",
  table: "Used inappropriate words at a Table for 4",
};

/**
 * Screens a nickname and counts the strike. Null means allowed. On the third strike inside the
 * window the tally is cleared and `suspend` is set; the caller writes it with suspendForProfanity.
 * A session that is already suspended should be told so before calling this, so nothing is counted.
 */
export async function screenNickname(store: StrikeStore, session: string, nickname: string, now = Date.now()): Promise<NicknameRefusal | null> {
  const tier = profanityInNickname(nickname);
  if (!tier) return null;
  const key = `nk:${session}`;
  const held = await store.get<{ count: number; first: number }>(key);
  const record = held && now - held.first < NICKNAME_STRIKE_WINDOW_MS ? { ...held } : { count: 0, first: now };
  record.count += 1;
  if (record.count >= NICKNAME_STRIKES) {
    await store.delete(key);
    return {
      ok: false, reason: "profanity", tier, suspended: true, strikes: NICKNAME_STRIKES, limit: NICKNAME_STRIKES,
      error: "You kept using a nickname with inappropriate words, so you've been suspended for 1 hour.",
      suspend: { minutes: NICKNAME_STRIKE_SUSPEND_MINUTES, reason: "Kept using a nickname with inappropriate words" },
    };
  }
  await store.put(key, record);
  return {
    ok: false, reason: "nickname-warning", tier, suspended: false, strikes: record.count, limit: NICKNAME_STRIKES,
    error: "Your nickname contains inappropriate words. Please choose a different one.",
  };
}

/**
 * Screens a chat room or Table for 4 message. Null means send it. Low and Medium are blocked
 * without a strike; High counts one in this conversation or table, and the third sets `suspend`.
 * The caller then suspends, and ends the conversation (chat room) or frees the seat (table).
 */
export async function screenChatMessage(
  store: StrikeStore,
  session: string,
  text: string,
  place: ChatPlace,
  options: { isAdmin?: boolean } = {},
): Promise<ChatRefusal | null> {
  if (options.isAdmin) return null;
  const tier = profanityInMessage(text);
  if (!tier) return null;
  if (tier !== "high") return { ok: false, reason: "profanity", tier, error: FAILED };
  const key = `pf:${session}`;
  const strikes = ((await store.get<number>(key)) || 0) + 1;
  await store.put(key, strikes);
  if (strikes < CHAT_HIGH_STRIKES) {
    return { ok: false, reason: "profanity", tier, strikes, error: `${FAILED} Don't do it again, or you'll face consequences.` };
  }
  return {
    ok: false, reason: "profanity", tier, strikes, suspended: true, error: FAILED,
    suspend: { minutes: CHAT_HIGH_SUSPEND_MINUTES, reason: SUSPEND_REASON[place] },
  };
}

/**
 * Suspends a session for the filter. It never shortens a suspension already running and never
 * lifts a ban: banned stays as it is, and the later of the two end times wins. Returns the end.
 */
export async function suspendForProfanity(db: D1Database, session: string, minutes: number, reason: string, now = Date.now()) {
  const until = new Date(now + minutes * 60_000).toISOString();
  await db
    .prepare(
      `INSERT INTO moderation_records (session_id, banned, suspended_until, reason, updated_at, updated_by)
       VALUES (?1, 0, ?2, ?3, ?4, 'profanity filter')
       ON CONFLICT (session_id) DO UPDATE SET
         suspended_until = CASE
           WHEN moderation_records.suspended_until IS NOT NULL AND moderation_records.suspended_until > excluded.suspended_until
             THEN moderation_records.suspended_until ELSE excluded.suspended_until END,
         reason = excluded.reason, updated_at = excluded.updated_at, updated_by = excluded.updated_by`,
    )
    .bind(session, until, reason, new Date(now).toISOString())
    .run();
  return until;
}

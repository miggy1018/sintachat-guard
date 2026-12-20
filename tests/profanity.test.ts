import { describe, expect, it } from "vitest";
import {
  CHAT_HIGH_STRIKES, CHAT_HIGH_SUSPEND_MINUTES, NICKNAME_STRIKE_SUSPEND_MINUTES, NICKNAME_STRIKE_WINDOW_MS,
  profanityInAnnouncement, profanityInMessage, profanityInNickname, screenChatMessage, screenNickname,
  suspendForProfanity, type StrikeStore,
} from "../src/server/index";

/** A pretend Durable Object storage. */
function store() {
  const map = new Map<string, unknown>();
  return {
    map,
    get: async (key: string) => map.get(key),
    put: async (key: string, value: unknown) => { map.set(key, value) },
    delete: async (key: string) => map.delete(key),
  } as unknown as StrikeStore & { map: Map<string, unknown> };
}

describe("the filter", () => {
  it("reads chat word by word, so ordinary words pass", () => {
    for (const clean of ["potato", "computation", "peacock", "dumb as a rock", "hello po", ""]) {
      expect(profanityInMessage(clean)).toBeNull();
    }
  });

  it("gives the highest tier a message matches", () => {
    expect(profanityInMessage("that's bullshit")).toBe("low");
    expect(profanityInMessage("you're an asshole")).toBe("medium");
    expect(profanityInMessage("lf fwb")).toBe("high");
    expect(profanityInMessage("bullshit, horny")).toBe("high");
  });

  it("catches look-alikes, stretched letters and joined phrases", () => {
    expect(profanityInMessage("T4NGA")).toBe("low");
    expect(profanityInMessage("d3d3")).toBe("high");
    expect(profanityInMessage("h0rnyyy")).toBe("high");
    expect(profanityInMessage("motherfucker!!")).toBe("medium");
    expect(profanityInMessage("jackass")).toBe("low");
  });

  it("reads nicknames inside words and at capitals", () => {
    expect(profanityInNickname("BigDick")).toBe("medium");
    expect(profanityInNickname("xxhornyboyxx")).toBe("high");
    expect(profanityInNickname("LF FwB")).toBe("high");
    expect(profanityInNickname("Mother Fucker")).toBe("medium");
    expect(profanityInNickname("Kai")).toBeNull();
  });

  it("reads spaced-out letters in announcements without joining real words", () => {
    expect(profanityInAnnouncement("k-a-n-t-o-t")).toBe("high");
    expect(profanityInAnnouncement("a b i t c h here")).toBe("medium");
    expect(profanityInAnnouncement("welcome Gina Moore")).toBeNull();
    expect(profanityInAnnouncement("put a book down")).toBeNull();
  });
});

describe("nicknames", () => {
  it("warns twice, then suspends for an hour and clears the tally", async () => {
    const s = store();
    const first = await screenNickname(s, "a", "BigDick", 0);
    expect(first).toMatchObject({ reason: "nickname-warning", strikes: 1, limit: 3, suspended: false });
    expect(await screenNickname(s, "a", "BigDick", 1)).toMatchObject({ strikes: 2, suspended: false });
    const third = await screenNickname(s, "a", "BigDick", 2);
    expect(third).toMatchObject({ reason: "profanity", suspended: true, suspend: { minutes: NICKNAME_STRIKE_SUSPEND_MINUTES } });
    expect(s.map.size).toBe(0);
  });

  it("lets a clean nickname through without counting", async () => {
    const s = store();
    expect(await screenNickname(s, "a", "Kai")).toBeNull();
    expect(s.map.size).toBe(0);
  });

  it("starts the count again after a day", async () => {
    const s = store();
    await screenNickname(s, "a", "BigDick", 0);
    await screenNickname(s, "a", "BigDick", 1);
    expect(await screenNickname(s, "a", "BigDick", NICKNAME_STRIKE_WINDOW_MS + 1)).toMatchObject({ strikes: 1, suspended: false });
  });
});

describe("chat room and table for 4", () => {
  it("blocks low and medium without a strike", async () => {
    const s = store();
    expect(await screenChatMessage(s, "a", "bullshit", "chatroom")).toMatchObject({ tier: "low", reason: "profanity" });
    expect(await screenChatMessage(s, "a", "asshole", "table")).toMatchObject({ tier: "medium" });
    expect(s.map.size).toBe(0);
  });

  it("warns on high, and the third suspends for a day with the place in the reason", async () => {
    for (const [place, reason] of [["chatroom", "in a conversation"], ["table", "at a Table for 4"]] as const) {
      const s = store();
      for (let i = 1; i < CHAT_HIGH_STRIKES; i++) {
        const warned = await screenChatMessage(s, "a", "horny", place);
        expect(warned).toMatchObject({ strikes: i, tier: "high" });
        expect(warned?.suspend).toBeUndefined();
        expect(warned?.error).toContain("Don't do it again");
      }
      const last = await screenChatMessage(s, "a", "horny", place);
      expect(last).toMatchObject({ suspended: true, suspend: { minutes: CHAT_HIGH_SUSPEND_MINUTES } });
      expect(last?.suspend?.reason).toContain(reason);
    }
  });

  it("never screens admins and passes clean messages", async () => {
    const s = store();
    expect(await screenChatMessage(s, "a", "horny", "chatroom", { isAdmin: true })).toBeNull();
    expect(await screenChatMessage(s, "a", "kumain ka na?", "table")).toBeNull();
  });
});

describe("suspendForProfanity", () => {
  it("writes one upsert that keeps the later end time", async () => {
    let sql = "";
    let bound: unknown[] = [];
    const db = {
      prepare: (text: string) => ({
        bind: (...args: unknown[]) => { sql = text; bound = args; return { run: async () => ({}) } },
      }),
    } as unknown as D1Database;
    const until = await suspendForProfanity(db, "a", 60, "test", Date.UTC(2026, 11, 21));
    expect(until).toBe("2026-12-21T01:00:00.000Z");
    expect(bound).toEqual(["a", until, "test", "2026-12-21T00:00:00.000Z"]);
    expect(sql).toContain("ON CONFLICT (session_id)");
    expect(sql).toContain("moderation_records.suspended_until > excluded.suspended_until");
  });
});

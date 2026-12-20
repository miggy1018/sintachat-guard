// The profanity filter: reads a piece of text against the word list (words.ts) and says the
// highest tier it matches, or null when it is clean. Three readings, from loosest to strictest:
//
//   profanityInMessage       chat room and Table for 4 messages, word by word, so ordinary talk
//                            ("potato", "computation", "peacock") is never blocked.
//   profanityInNickname      nicknames, usernames and typed interests: also inside a word for the
//                            longer entries, and split at capitals ("BigDick").
//   profanityInAnnouncement  paid, public text such as a Loudspeaker: the nickname reading plus
//                            letters spaced out to get past a filter ("f u c k", "k-a-n-t-o-t").
//
// Pure functions with no storage: what happens after a match lives in rules.ts.

import { HIGH, LOW, MEDIUM } from "./words";

export type ProfanityTier = "low" | "medium" | "high";

const RANK: Record<ProfanityTier, number> = { low: 1, medium: 2, high: 3 };
// "!" is left out on purpose: it is far more often an exclamation mark than an i, and reading it
// as one turned "motherfucker!!" into "motherfuckerii", which matched nothing.
const LEET: Record<string, string> = { "@": "a", "4": "a", "3": "e", "1": "i", "0": "o", "$": "s", "5": "s", "7": "t" };

/** Lowercase, look-alikes swapped for letters, everything that is not a letter a space. */
function normalize(text: string) {
  return text
    .toLowerCase()
    .replace(/[@4310$57]/g, (ch) => LEET[ch] || ch)
    .replace(/[^a-z]+/g, " ")
    .trim();
}

/**
 * A token pattern that tolerates stretched letters -- "fuuuck" -- without letting a listed double
 * shrink: "ass" needs at least two s's, so "dumb as a rock" never reads as "dumb ass".
 */
function tokenPattern(word: string) {
  let pattern = "";
  for (const ch of word) pattern += `${ch}+`;
  return new RegExp(`^${pattern}$`);
}

type Entry = { tier: ProfanityTier; tokens: RegExp[]; joined: RegExp; letters: string };

const ENTRIES: Entry[] = (() => {
  const out: Entry[] = [];
  const seen = new Set<string>();
  for (const [tier, words] of [["low", LOW], ["medium", MEDIUM], ["high", HIGH]] as const) {
    for (const word of words) {
      const clean = normalize(word);
      if (!clean || seen.has(clean)) continue;
      seen.add(clean);
      const parts = clean.split(" ");
      out.push({ tier, tokens: parts.map(tokenPattern), joined: tokenPattern(parts.join("")), letters: parts.join("") });
    }
  }
  return out;
})();

function matchTokens(tokens: string[], strict: boolean): ProfanityTier | null {
  let found: ProfanityTier | null = null;
  const raise = (tier: ProfanityTier) => { if (!found || RANK[tier] > RANK[found]) found = tier; };
  for (const entry of ENTRIES) {
    if (found && RANK[entry.tier] <= RANK[found]) continue;
    const n = entry.tokens.length;
    let hit = false;
    for (let i = 0; i + n <= tokens.length && !hit; i++) {
      hit = entry.tokens.every((pattern, k) => pattern.test(tokens[i + k] ?? ""));
    }
    // A phrase written without its spaces or hyphen -- "jackass", "motherfucker".
    if (!hit && n > 1) hit = tokens.some((token) => entry.joined.test(token));
    // Nicknames squash words together ("fuckboy"), so there the longer entries also count when
    // they sit inside a word. Chat keeps whole words: "potato" is not "pota", "computation" not
    // "puta", "peacock" not "cock".
    if (!hit && strict && entry.letters.length >= 5) hit = tokens.some((token) => token.includes(entry.letters));
    if (hit) raise(entry.tier);
  }
  return found;
}

/** The highest tier a chat message matches, or null if it is clean. */
export function profanityInMessage(text: string): ProfanityTier | null {
  const clean = normalize(text);
  return clean ? matchTokens(clean.split(" "), false) : null;
}

/**
 * The highest tier a nickname matches, or null. Split at capital letters as well as spaces, so
 * "BigDick" reads as "big dick", and with the stricter inside-a-word rule above.
 */
export function profanityInNickname(nickname: string): ProfanityTier | null {
  const spaced = nickname.replace(/([a-z])([A-Z])/g, "$1 $2");
  const clean = normalize(spaced);
  if (!clean) return null;
  const tokens = clean.split(" ");
  // The words as typed, too, split at spaces only. Splitting at capitals breaks a word written in
  // mixed case -- "LF FwB" reads as "lf fw b" -- so on its own it let short entries through.
  const asTyped = normalize(nickname).split(" ");
  // Also the whole nickname with its spaces taken out: "f u c k" or "Mother Fucker".
  return matchTokens([...tokens, ...asTyped, tokens.join("")], true);
}

/**
 * The strictest reading, for words that are paid for and put in front of everyone: a Loudspeaker
 * announcement.
 *
 * A chat message is read word by word, because the chat would otherwise block ordinary talk.
 * An announcement is short, public and bought, so it is read the way a nickname is -- inside a
 * word for the longer entries ("fuckboy") -- and one thing more: letters spaced out to get past
 * a word filter. "f u c k", "f.u.c.k" and "k-a-n-t-o-t" are put back together before matching.
 * Only runs of single letters are joined, so "I a m" costs nothing and the words around them are
 * left alone.
 *
 * It still does not read the whole text with its spaces removed: that is what makes "Gina Moore"
 * contain "inamo", and a paying customer should not be refused for a name.
 */
export function profanityInAnnouncement(text: string): ProfanityTier | null {
  const spaced = text.replace(/([a-z])([A-Z])/g, "$1 $2");
  const clean = normalize(spaced);
  if (!clean) return null;
  const tokens = clean.split(" ");
  const joinedRuns: string[] = [];
  let run = "";
  for (const token of tokens) {
    if (token.length === 1) { run += token; continue }
    if (run.length > 1) joinedRuns.push(run);
    run = "";
  }
  if (run.length > 1) joinedRuns.push(run);
  let found = matchTokens([...tokens, ...joinedRuns], true);

  // A word split by a hyphen, dot or underscore with no spaces -- "tang-ina", "po_ta" -- read as
  // the one word it is written as. Whole words only: pairing neighbours across a real space is
  // how "put a book" would become "puta".
  const closedUp = normalize(text.replace(/(?<=[A-Za-z])[-_.*]+(?=[A-Za-z])/g, ""));
  if (closedUp !== clean) {
    const again = matchTokens(closedUp.split(" "), false);
    if (again && (!found || RANK[again] > RANK[found])) found = again;
  }

  // One word that is never innocent as a prefix, so "fuckboy" and "fucked" are caught although
  // "fuck" is too short for the inside-a-word rule above.
  if (tokens.some((token) => token.includes("fuck")) && (!found || RANK.medium > RANK[found])) found = "medium";
  return found;
}

/** True when `a` is a stricter tier than `b` (null counts as clean). */
export function higherTier(a: ProfanityTier | null, b: ProfanityTier | null): boolean {
  return a !== null && (b === null || RANK[a] > RANK[b]);
}

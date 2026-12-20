// The free lists behind the VPN, datacenter and Tor flags (brief, feature A).
//
// X4BNet/lists_vpn publishes no license, so its data is never bundled in this repo: the scheduled
// worker downloads it and keeps one copy in R2, and every isolate reads that copy at most once an
// hour. The Tor list is the Tor Project's own public exit list. (miggy, 2026-12-21)

export const LIST_SOURCES = {
  vpnAsns: "https://raw.githubusercontent.com/X4BNet/lists_vpn/main/input/vpn/ASN.txt",
  vpnKeywords: "https://raw.githubusercontent.com/X4BNet/lists_vpn/main/input/vpn/Keywords.txt",
  datacenterAsns: "https://raw.githubusercontent.com/X4BNet/lists_vpn/main/input/datacenter/ASN.txt",
  datacenterKeywords: "https://raw.githubusercontent.com/X4BNet/lists_vpn/main/input/datacenter/Keywords.txt",
  torExits: "https://check.torproject.org/torbulkexitlist",
} as const;

export const LISTS_KEY = "guard/lists.json";

export type Lists = {
  builtAt: string;
  vpnAsns: number[];
  vpnKeywords: string[];
  datacenterAsns: number[];
  datacenterKeywords: string[];
  torExits: string[];
};

/** The lists as sets, for quick lookups. */
export type ListIndex = {
  builtAt: string;
  vpnAsns: Set<number>;
  vpnKeywords: string[];
  datacenterAsns: Set<number>;
  datacenterKeywords: string[];
  torExits: Set<string>;
};

export const EMPTY_INDEX: ListIndex = {
  builtAt: "",
  vpnAsns: new Set(),
  vpnKeywords: [],
  datacenterAsns: new Set(),
  datacenterKeywords: [],
  torExits: new Set(),
};

const lines = (text: string) =>
  text.split(/\r?\n/).map((line) => line.replace(/#.*/, "").trim()).filter(Boolean);

/** "AS9009 # M247" lines -> 9009. Anything else is skipped. */
export function parseAsns(text: string): number[] {
  const out = new Set<number>();
  for (const line of lines(text)) {
    const match = line.match(/^AS?(\d{1,10})$/i);
    if (match) out.add(Number(match[1]));
  }
  return [...out];
}

/**
 * One keyword per line, matched later against the start of a word in Cloudflare's asOrganization.
 * A line starting with "-" excludes a network in X4BNet's own build; it is kept with its "-" so
 * the match can honor it. (miggy, 2026-12-21)
 */
export function parseKeywords(text: string): string[] {
  return [...new Set(lines(text).map((line) => line.toLowerCase()).filter((word) => word.replace(/^-/, "").length >= 3))];
}

const escape = (word: string) => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** True when a keyword starts a word in the name and no "-" keyword does. */
export function matchesKeywords(name: string, keywords: string[]): boolean {
  const text = name.toLowerCase();
  if (!text) return false;
  const at = (word: string) => new RegExp(`(?:^|[^a-z0-9])${escape(word)}`).test(text);
  const excluded = keywords.some((word) => word.startsWith("-") && at(word.slice(1)));
  return !excluded && keywords.some((word) => !word.startsWith("-") && at(word));
}

/** One address per line. */
export function parseAddresses(text: string): string[] {
  return [...new Set(lines(text).filter((line) => /^[0-9a-f.:]{3,45}$/i.test(line)).map((line) => line.toLowerCase()))];
}

export function indexLists(lists: Lists): ListIndex {
  return {
    builtAt: lists.builtAt,
    vpnAsns: new Set(lists.vpnAsns),
    vpnKeywords: lists.vpnKeywords,
    datacenterAsns: new Set(lists.datacenterAsns),
    datacenterKeywords: lists.datacenterKeywords,
    torExits: new Set(lists.torExits),
  };
}

type Bucket = Pick<R2Bucket, "get" | "put">;

/**
 * Download every list and store them together. A list that fails to download, or comes back
 * suspiciously short, keeps its last good copy, so one bad day never empties a flag.
 * Meant for the scheduled worker, once a day.
 */
export async function refreshLists(bucket: Bucket, fetcher: typeof fetch = fetch): Promise<Lists> {
  const previous = await readLists(bucket);
  const download = async (url: string) => {
    try {
      const response = await fetcher(url, { headers: { "User-Agent": "sintachat-guard" } });
      return response.ok ? await response.text() : null;
    } catch {
      return null;
    }
  };
  const [vpnAsns, vpnKeywords, datacenterAsns, datacenterKeywords, torExits] = await Promise.all([
    download(LIST_SOURCES.vpnAsns),
    download(LIST_SOURCES.vpnKeywords),
    download(LIST_SOURCES.datacenterAsns),
    download(LIST_SOURCES.datacenterKeywords),
    download(LIST_SOURCES.torExits),
  ]);
  // Minimum sizes well under today's (27 VPN ASNs, ~960 datacenter ASNs, ~1,300 Tor exits).
  const keep = <T>(text: string | null, parse: (text: string) => T[], min: number, old: T[] | undefined) => {
    const parsed = text ? parse(text) : [];
    return parsed.length >= min ? parsed : old ?? parsed;
  };
  const lists: Lists = {
    builtAt: new Date().toISOString(),
    vpnAsns: keep(vpnAsns, parseAsns, 5, previous?.vpnAsns),
    vpnKeywords: keep(vpnKeywords, parseKeywords, 1, previous?.vpnKeywords),
    datacenterAsns: keep(datacenterAsns, parseAsns, 100, previous?.datacenterAsns),
    datacenterKeywords: keep(datacenterKeywords, parseKeywords, 1, previous?.datacenterKeywords),
    torExits: keep(torExits, parseAddresses, 100, previous?.torExits),
  };
  await bucket.put(LISTS_KEY, JSON.stringify(lists), { httpMetadata: { contentType: "application/json" } });
  cached = { index: indexLists(lists), at: Date.now() };
  return lists;
}

export async function readLists(bucket: Pick<R2Bucket, "get">): Promise<Lists | null> {
  try {
    const object = await bucket.get(LISTS_KEY);
    return object ? ((await object.json()) as Lists) : null;
  } catch {
    return null;
  }
}

const HOUR = 60 * 60 * 1000;
let cached: { index: ListIndex; at: number } | null = null;

/** The lists for this isolate: one R2 read an hour at most. Empty (no flags) until the first refresh. */
export async function loadLists(bucket: Pick<R2Bucket, "get">, now = Date.now()): Promise<ListIndex> {
  if (cached && now - cached.at < HOUR) return cached.index;
  const lists = await readLists(bucket);
  const index = lists ? indexLists(lists) : cached?.index ?? EMPTY_INDEX;
  cached = { index, at: now };
  return index;
}

/** For tests. */
export const forgetLists = () => { cached = null };

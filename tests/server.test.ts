import { describe, expect, it } from "vitest";
import {
  connectionCheck, dangerLevel, indexLists, loadLists, forgetLists, parseAddresses, parseAsns,
  parseGuard, parseKeywords, matchesKeywords, refreshLists, zoneCheck, cleanZone, LIST_SOURCES, LISTS_KEY, type Lists,
} from "../src/server/index";
import { browserFamily } from "../src/browser/readings";
import { guardHeader } from "../src/browser/prints";
import { engine } from "../src/browser/signals";

const lists: Lists = {
  builtAt: "2026-12-21T00:00:00.000Z",
  vpnAsns: [9009, 209854],
  vpnKeywords: ["nordvpn"],
  datacenterAsns: [9009, 16509, 14061],
  datacenterKeywords: ["hosting"],
  torExits: ["171.25.193.25"],
};
const index = indexLists(lists);

/** A pretend R2 bucket. */
function bucket(start?: Lists) {
  const store = new Map<string, string>();
  if (start) store.set(LISTS_KEY, JSON.stringify(start));
  return {
    store,
    get: async (key: string) => (store.has(key) ? { json: async () => JSON.parse(store.get(key)!) } : null),
    put: async (key: string, value: string) => { store.set(key, value) },
  } as unknown as R2Bucket & { store: Map<string, string> };
}

describe("lists", () => {
  it("reads ASN lines with comments", () => {
    expect(parseAsns("AS9009 # M247, GB (NordVPN)\nAS20448 # x\n# only a comment\nnot an asn\nAS9009")).toEqual([9009, 20448]);
  });
  it("reads keywords and addresses", () => {
    expect(parseKeywords("NordVPN\nvpn # x\nab\n-zz\n")).toEqual(["nordvpn", "vpn"]);
    expect(parseAddresses("171.25.193.25\n2001:DB8::1\n<html>\n")).toEqual(["171.25.193.25", "2001:db8::1"]);
  });
  it("keeps the last good list when a download fails or comes back short", async () => {
    const store = bucket(lists);
    const fake = (async (url: string) => {
      if (url === LIST_SOURCES.torExits) return new Response("oops", { status: 500 });
      if (url === LIST_SOURCES.datacenterAsns) return new Response("AS1\nAS2");
      if (url === LIST_SOURCES.vpnAsns) return new Response(["AS1", "AS2", "AS3", "AS4", "AS5", "AS6"].join("\n"));
      return new Response("somevpn");
    }) as typeof fetch;
    const next = await refreshLists(store, fake);
    expect(next.vpnAsns).toEqual([1, 2, 3, 4, 5, 6]);
    expect(next.datacenterAsns).toEqual(lists.datacenterAsns);
    expect(next.torExits).toEqual(lists.torExits);
    expect(JSON.parse(store.store.get(LISTS_KEY)!).vpnAsns).toEqual([1, 2, 3, 4, 5, 6]);
  });
  it("reads R2 at most once an hour", async () => {
    forgetLists();
    let reads = 0;
    const store = bucket(lists);
    const counted = { get: async (key: string) => { reads++; return store.get(key) } } as unknown as R2Bucket;
    await loadLists(counted, 0);
    await loadLists(counted, 30 * 60 * 1000);
    expect(reads).toBe(1);
    await loadLists(counted, 61 * 60 * 1000);
    expect(reads).toBe(2);
  });
});

describe("connection", () => {
  it("flags a VPN network by ASN and doesn't also call it a datacenter", () => {
    const check = connectionCheck({ asn: 9009, asOrganization: "M247 Europe SRL", country: "GB" }, "1.2.3.4", index, "Asia/Manila");
    expect(check).toMatchObject({ vpn: true, datacenter: false, tor: false, timeZone: "mismatch" });
  });
  it("flags a VPN by its network name", () => {
    expect(connectionCheck({ asn: 1, asOrganization: "NordVPN S.A." }, "", index).vpn).toBe(true);
  });
  it("flags a datacenter", () => {
    expect(connectionCheck({ asn: 16509, asOrganization: "Amazon.com", country: "SG" }, "", index)).toMatchObject({ vpn: false, datacenter: true });
  });
  it("flags Tor by exit address or Cloudflare's T1 country", () => {
    expect(connectionCheck({ asn: 1 }, "171.25.193.25", index).tor).toBe(true);
    expect(connectionCheck({ asn: 1, country: "T1" }, "9.9.9.9", index).tor).toBe(true);
  });
  it("leaves a normal Philippine phone alone", () => {
    const check = connectionCheck({ asn: 132199, asOrganization: "Globe Telecom Inc.", country: "PH" }, "112.198.1.1", index, "Asia/Manila");
    expect(check).toMatchObject({ vpn: false, datacenter: false, tor: false, timeZone: "matches", network: "Globe Telecom Inc." });
  });
});

describe("time zone", () => {
  it("knows which countries use a zone", () => {
    expect(zoneCheck("Asia/Manila", "PH")).toBe("matches");
    expect(zoneCheck("Asia/Manila", "US")).toBe("mismatch");
    expect(zoneCheck("Asia/Bangkok", "VN")).toBe("matches");
  });
  it("understands old zone names", () => {
    expect(cleanZone("Asia/Calcutta")).toBe("Asia/Kolkata");
    expect(zoneCheck("Asia/Calcutta", "IN")).toBe("matches");
  });
  it("can't tell for junk, UTC or unknown countries", () => {
    expect(zoneCheck("UTC", "PH")).toBe("unknown");
    expect(zoneCheck("<script>", "PH")).toBe("unknown");
    expect(zoneCheck("Asia/Manila", "XX")).toBe("unknown");
    expect(zoneCheck("Asia/Manila", "")).toBe("unknown");
  });
});

describe("X-Guard header", () => {
  const stable = "a".repeat(32);
  const detail = "b".repeat(32);
  it("goes there and back", () => {
    const header = guardHeader({ stable, detail, timeZone: "America/Argentina/Buenos_Aires", privateWindow: "likely", automation: false });
    expect(parseGuard(header)).toEqual({ stable, detail, timeZone: "America/Argentina/Buenos_Aires", privateWindow: "likely", automation: false });
  });
  it("throws away anything malformed", () => {
    expect(parseGuard("v1;s=XYZ;d=;tz=Mars/Base;p=9;a=yes")).toEqual({ stable: "", detail: "", timeZone: "", privateWindow: "unknown", automation: false });
    expect(parseGuard("v2;s=" + stable).stable).toBe("");
    expect(parseGuard(null).stable).toBe("");
  });
});

describe("danger level", () => {
  const calm = { vpn: false, tor: false, datacenter: false, timeZone: "matches" as const };
  const person = { privateWindow: "unlikely" as const, automation: false };
  it("is 0 for a normal person", () => {
    expect(dangerLevel({ banned: null, connection: calm, guard: person })).toEqual({ level: 0, warnings: [] });
  });
  it("counts a banned-device match double, except a phone-model match", () => {
    expect(dangerLevel({ banned: "stable", connection: calm, guard: person }).level).toBe(2);
    expect(dangerLevel({ banned: "phone", connection: calm, guard: person }).level).toBe(1);
  });
  it("matches the brief's example: print match, VPN, private window", () => {
    const danger = dangerLevel({ banned: "detail", connection: { ...calm, vpn: true }, guard: { ...person, privateWindow: "likely" } });
    expect(danger.level).toBe(4);
    expect(danger.warnings).toEqual(["banned-detail", "vpn", "private-window"]);
  });
  it("never goes past 5", () => {
    const danger = dangerLevel({
      banned: "token",
      connection: { vpn: true, tor: true, datacenter: true, timeZone: "mismatch" },
      guard: { privateWindow: "likely", automation: true },
    });
    expect(danger.level).toBe(5);
  });
});

describe("browser family", () => {
  it("reads the family, never the version", () => {
    expect(browserFamily("Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/26.0 Chrome/122 Mobile Safari/537.36")).toBe("samsung");
    expect(browserFamily("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [FBAN/FBIOS;FBAV/480.0]")).toBe("facebook");
    expect(browserFamily("Mozilla/5.0 (iPhone) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1")).toBe("safari");
    expect(browserFamily("anything", true)).toBe("brave");
  });
});

describe("engine", () => {
  it("picks the private-window test by engine, not brand", () => {
    expect(engine("Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36")).toBe("chromium");
    expect(engine("Mozilla/5.0 (iPhone) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0 Mobile/15E148 Safari/604.1")).toBe("webkit");
    expect(engine("Mozilla/5.0 (Android 14; Mobile; rv:133.0) Gecko/133.0 Firefox/133.0")).toBe("gecko");
    expect(engine("Mozilla/5.0 (iPhone) AppleWebKit/605.1.15 (KHTML, like Gecko) FxiOS/133.0 Mobile/15E148 Safari/605.1.15")).toBe("webkit");
  });
});

describe("keywords", () => {
  it("matches the start of a word, honors exclusions", () => {
    const words = parseKeywords("# note\nHost\nVPN\n-hostel\n");
    expect(words).toEqual(["host", "vpn", "-hostel"]);
    expect(matchesKeywords("Hostinger International", words)).toBe(true);
    expect(matchesKeywords("Ghost Networks", words)).toBe(false);
    expect(matchesKeywords("Hostel Wi-Fi Co", words)).toBe(false);
    expect(matchesKeywords("Globe Telecom Inc.", words)).toBe(false);
    expect(matchesKeywords("", words)).toBe(false);
  });
});

describe("X-Guard header, broken input", () => {
  it("leaves a bad time zone empty instead of throwing", () => {
    expect(parseGuard("v1;s=;d=;tz=%E0%A4%A;p=1;a=0")).toMatchObject({ timeZone: "", privateWindow: "likely" });
  });
});

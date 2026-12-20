// Time zone vs. country (brief, Device Check card): the browser's time zone, sent as plain text
// beside the print, against Cloudflare's cf.country. A mismatch is a common VPN sign, never proof:
// travelers and people who set their phone to another zone trip it too. (miggy, 2026-12-21)

import { ZONES, ZONE_ALIASES } from "./data/zones";

export type ZoneCheck = "matches" | "mismatch" | "unknown";

/** A real IANA zone name, or "" for anything else. */
export function cleanZone(value: string | null | undefined): string {
  const zone = String(value || "").trim().slice(0, 64);
  if (!/^[A-Za-z_]+(?:\/[A-Za-z0-9_+\-]+){1,2}$/.test(zone)) return "";
  return ZONES[zone] ? zone : ZONE_ALIASES[zone] ?? "";
}

export function zoneCheck(timeZone: string | null | undefined, country: string | null | undefined): ZoneCheck {
  const zone = cleanZone(timeZone);
  const code = String(country || "").toUpperCase();
  // T1 is Tor, XX unknown: Cloudflare can't place those.
  if (!zone || !/^[A-Z]{2}$/.test(code) || code === "XX" || code === "T1") return "unknown";
  return ZONES[zone]?.includes(code) ? "matches" : "mismatch";
}

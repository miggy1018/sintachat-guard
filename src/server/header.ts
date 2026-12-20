// What the browser sends beside today's X-Device codes: one header, X-Guard, and a `guard`
// parameter for sockets, like `device`. Everything in it is either a one-way hash or a plain
// fact the Device Check card shows. Anything malformed is left empty, never trusted.
//
//   v1;s=<stable print>;d=<detail print>;tz=<time zone>;p=<private 0/1/?>;a=<automation 0/1>
//
// (miggy, 2026-12-21)

import { cleanZone } from "./timezone";

export const GUARD_HEADER = "X-Guard";

export type GuardCodes = {
  stable: string;
  detail: string;
  timeZone: string;
  privateWindow: "likely" | "unlikely" | "unknown";
  automation: boolean;
};

export const NO_GUARD: GuardCodes = { stable: "", detail: "", timeZone: "", privateWindow: "unknown", automation: false };

const decoded = (value: string) => { try { return decodeURIComponent(value) } catch { return "" } };
const hex32 = (value: string | undefined) => (/^[0-9a-f]{32}$/.test(value || "") ? (value as string) : "");

export function parseGuard(value: string | null | undefined): GuardCodes {
  const text = String(value || "").slice(0, 300);
  if (!text.startsWith("v1;")) return NO_GUARD;
  const fields = new Map<string, string>();
  for (const part of text.slice(3).split(";")) {
    const at = part.indexOf("=");
    if (at > 0) fields.set(part.slice(0, at), part.slice(at + 1));
  }
  const p = fields.get("p");
  return {
    stable: hex32(fields.get("s")),
    detail: hex32(fields.get("d")),
    timeZone: cleanZone(decoded(fields.get("tz") || "")),
    privateWindow: p === "1" ? "likely" : p === "0" ? "unlikely" : "unknown",
    automation: fields.get("a") === "1",
  };
}

export function guardOf(request: Request, url?: URL): GuardCodes {
  return parseGuard(request.headers.get(GUARD_HEADER) || url?.searchParams.get("guard"));
}

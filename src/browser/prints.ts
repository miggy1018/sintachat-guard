// The two prints, plus today's SintaChat print for side-by-side testing (plan step 1).
//
//   stable  hardware, screen, time zone, first language and browser family: what private windows
//           leave alone. A match blocks on its own (decided by aky, 2026-12-20), with Let Through
//           and appeals as the safeguards, so step 1 must count collisions before it goes live.
//   detail  canvas, audio and fonts. An exact match blocks, as today's print does.
//
// Both are one-way SHA-256 codes, cut to 32 hex characters like today's. (miggy, 2026-12-21)

import { collectReadings, type Reading } from "./readings";
import { automation, privateWindow, type PrivateGuess } from "./signals";

export async function sha32(text: string): Promise<string> {
  if (!globalThis.crypto?.subtle) return ""; // only on https or localhost
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("").slice(0, 32);
}

export type Prints = {
  stable: string;
  detail: string;
  timeZone: string;
  privateWindow: PrivateGuess;
  automation: boolean;
  readings: Reading[];
};

const join = (readings: Reading[], group: "stable" | "detail") =>
  readings.filter((reading) => reading.group === group).map((reading) => `${reading.key}=${reading.value}`).join("|");

export async function prints(): Promise<Prints> {
  const [readings, guess] = await Promise.all([collectReadings(), privateWindow()]);
  const detailParts = join(readings, "detail");
  // A browser that blocks all three detail readings has no detail print at all.
  const detailEmpty = readings.filter((reading) => reading.group === "detail").every((reading) => !reading.value);
  return {
    stable: await sha32(`sg-stable|${join(readings, "stable")}`),
    detail: detailEmpty ? "" : await sha32(`sg-detail|${detailParts}`),
    timeZone: readings.find((reading) => reading.key === "timeZone")?.value ?? "",
    privateWindow: guess,
    automation: automation(),
    readings,
  };
}

/** The X-Guard header value (server: parseGuard). */
export function guardHeader(value: Pick<Prints, "stable" | "detail" | "timeZone" | "privateWindow" | "automation">): string {
  const p = value.privateWindow === "likely" ? "1" : value.privateWindow === "unlikely" ? "0" : "?";
  return `v1;s=${value.stable};d=${value.detail};tz=${encodeURIComponent(value.timeZone)};p=${p};a=${value.automation ? 1 : 0}`;
}

let once: Promise<string> | null = null;

/** The header for this page load, worked out once. "" on the server or if it fails. */
export function guardCodes(): Promise<string> {
  if (typeof window === "undefined") return Promise.resolve("");
  once ??= prints().then(guardHeader).catch(() => "");
  return once;
}

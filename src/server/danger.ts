// The danger level on the Device Check card, 0 to 5: one point per warning, two for a match to a
// banned device. It sorts the possible-evader list and nothing else. It never bans anyone by
// itself: a moderator decides (brief, feature C). (miggy, 2026-12-21)

import type { Connection } from "./connection";
import type { GuardCodes } from "./header";

/** Which code matched a banned device, strongest first. "phone" only ever flags. */
export type BannedMatch = "token" | "detail" | "stable" | "phone" | null;

export type Warning =
  | "banned-token" | "banned-detail" | "banned-stable" | "banned-phone"
  | "vpn" | "tor" | "datacenter" | "private-window" | "automation" | "time-zone";

export type Danger = { level: number; warnings: Warning[] };

export function dangerLevel(input: {
  banned: BannedMatch;
  connection: Pick<Connection, "vpn" | "tor" | "datacenter" | "timeZone">;
  guard: Pick<GuardCodes, "privateWindow" | "automation">;
}): Danger {
  const warnings: Warning[] = [];
  let points = 0;
  if (input.banned) {
    warnings.push(`banned-${input.banned}`);
    // A phone-model match is shared by every phone of that model, so it weighs like any warning.
    points += input.banned === "phone" ? 1 : 2;
  }
  const flag = (on: boolean, warning: Warning) => {
    if (on) { warnings.push(warning); points += 1 }
  };
  flag(input.connection.vpn, "vpn");
  flag(input.connection.tor, "tor");
  flag(input.connection.datacenter, "datacenter");
  flag(input.guard.privateWindow === "likely", "private-window");
  flag(input.guard.automation, "automation");
  flag(input.connection.timeZone === "mismatch", "time-zone");
  return { level: Math.min(5, points), warnings };
}

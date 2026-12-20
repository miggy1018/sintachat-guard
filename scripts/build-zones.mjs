// Builds src/server/data/zones.ts: which time zones belong to which country, for the
// "time zone vs. country" check. From the IANA time zone database (zone1970.tab and backward),
// which is in the public domain, so it is safe to bundle. Run again when the database changes.
import fs from "node:fs";

const base = "https://raw.githubusercontent.com/eggert/tz/main/";
const get = async (file) => {
  const response = await fetch(base + file);
  if (!response.ok) throw new Error(`${file}: ${response.status}`);
  return response.text();
};

const zones = {}; // zone -> country codes
for (const line of (await get("zone1970.tab")).split("\n")) {
  if (!line || line.startsWith("#")) continue;
  const [codes, , zone] = line.split("\t");
  zones[zone] = codes.split(",");
}
// Old names browsers still report (Asia/Calcutta for Asia/Kolkata, and so on).
const aliases = {};
for (const line of (await get("backward")).split("\n")) {
  const match = line.match(/^Link\s+(\S+)\s+(\S+)/);
  if (match && zones[match[1]]) aliases[match[2]] = match[1];
}

const out = `// Made by scripts/build-zones.mjs from the IANA time zone database (public domain). Do not edit.
// zone -> the countries that use it
export const ZONES: Record<string, string[]> = ${JSON.stringify(zones)};
// old zone name -> current name
export const ZONE_ALIASES: Record<string, string> = ${JSON.stringify(aliases)};
`;
fs.writeFileSync(new URL("../src/server/data/zones.ts", import.meta.url), out);
console.log(`${Object.keys(zones).length} zones, ${Object.keys(aliases).length} aliases`);

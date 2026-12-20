// Plan step 1: the private-window test. Open on a phone in a normal window, copy the result, open
// the same link in a private window and paste it in: the page shows which prints and readings
// changed. Pasting a result from a different phone shows whether the two share a stable print,
// the collision the stable print must avoid. Nothing is sent anywhere. (miggy, 2026-12-21)

import { prints, sha32, type Reading } from "../src/browser/index";
import { legacyPrint } from "../src/browser/legacy";

type Result = {
  v: 1;
  at: string;
  browser: string;
  privateWindow: string;
  automation: boolean;
  legacy: string;
  stable: string;
  detail: string;
  parts: Record<string, string>;
  ms: number;
};

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const short = (code: string) => (code ? `${code.slice(0, 4)}·${code.slice(4, 8)}·${code.slice(8, 12)}` : "none");

function show(reading: Reading) {
  const value = reading.value.startsWith("data:") ? `drawing, ${reading.value.length} characters` : reading.value || "(blocked or not available)";
  return value.length > 90 ? `${value.slice(0, 90)}…` : value;
}

async function run() {
  if (!globalThis.crypto?.subtle) {
    $("status").textContent = "This page needs https (or localhost) to work out the prints.";
    return;
  }
  const started = performance.now();
  const [now, legacy] = await Promise.all([prints(), legacyPrint()]);
  const ms = Math.round(performance.now() - started);
  const parts: Record<string, string> = {};
  for (const reading of now.readings) parts[reading.key] = reading.value ? (await sha32(reading.value)).slice(0, 8) : "";
  const result: Result = {
    v: 1,
    at: new Date().toISOString(),
    browser: now.readings.find((reading) => reading.key === "browser")?.value ?? "",
    privateWindow: now.privateWindow,
    automation: now.automation,
    legacy,
    stable: now.stable,
    detail: now.detail,
    parts,
    ms,
  };

  $("browser").textContent = result.browser;
  $("private").textContent = { likely: "Likely", unlikely: "Not likely", unknown: "Can't tell" }[now.privateWindow];
  $("automation").textContent = now.automation ? "Detected" : "Not detected";
  $("legacy").textContent = short(legacy);
  $("stable").textContent = short(now.stable);
  $("detail").textContent = short(now.detail);
  $("time").textContent = `${ms} ms`;
  const rows = now.readings.map((reading) => {
    const row = document.createElement("tr");
    row.innerHTML = `<th scope="row"></th><td class="group"></td><td class="value"></td><td class="ms"></td>`;
    const cells = row.children;
    cells[0]!.textContent = reading.key;
    cells[1]!.textContent = reading.group;
    cells[2]!.textContent = show(reading);
    cells[3]!.textContent = `${reading.ms.toFixed(1)} ms`;
    return row;
  });
  $("readings").replaceChildren(...rows);
  $("status").textContent = "";
  $("app").hidden = false;

  const text = JSON.stringify(result);
  $("copy").addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(text);
      $("copy").textContent = "Copied";
    } catch {
      $<HTMLTextAreaElement>("mine").hidden = false;
      $<HTMLTextAreaElement>("mine").value = text;
      $<HTMLTextAreaElement>("mine").select();
      $("copy").textContent = "Copy it from the box";
    }
  });

  $("compare").addEventListener("click", () => compare(result));
}

function compare(mine: Result) {
  const box = $<HTMLTextAreaElement>("other");
  const out = $("diff");
  let other: Result;
  try {
    other = JSON.parse(box.value.trim());
    if (other.v !== 1 || !other.parts) throw new Error();
  } catch {
    out.innerHTML = `<p class="error">That doesn't look like a result from this page. Paste the whole line.</p>`;
    box.focus();
    return;
  }
  const line = (label: string, a: string, b: string) => {
    const same = a === b && a !== "";
    return `<tr><th scope="row">${label}</th><td class="${same ? "same" : "changed"}">${same ? "Same" : a || b ? "Changed" : "Missing in both"}</td></tr>`;
  };
  const keys = [...new Set([...Object.keys(mine.parts), ...Object.keys(other.parts)])];
  out.innerHTML = `
    <p>Pasted: ${other.browser}, private window ${other.privateWindow}. This one: ${mine.browser}, private window ${mine.privateWindow}.</p>
    <table><tbody>
      ${line("Today's print", mine.legacy, other.legacy)}
      ${line("Stable print", mine.stable, other.stable)}
      ${line("Detail print", mine.detail, other.detail)}
      ${keys.map((key) => line(key, mine.parts[key] ?? "", other.parts[key] ?? "")).join("")}
    </tbody></table>
    <p class="hint">Same phone, normal vs private window: the stable print should say Same.
    Two different phones: the stable print should say Changed. If it says Same, that's a collision: write down both models.</p>`;
}

void run();

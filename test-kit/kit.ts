// Plan step 1: the private-window test. Open on a phone in a normal window, copy the result, open
// the same link in a private window and paste it in: the page shows which prints and readings
// changed. Pasting a result from a different phone shows whether the two share a stable print,
// the collision the stable print must avoid. Nothing is sent anywhere; the page's security policy
// forbids it. A pasted result is only ever shown as text. (miggy, 2026-12-21)

import { prints, privateWindow, sha32, type Reading } from "../src/browser/index";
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
const PRIVATE: Record<string, string> = { likely: "Likely", unlikely: "Not likely", unknown: "Can't tell" };

/** A tag with text in it, never HTML. */
function el<K extends keyof HTMLElementTagNameMap>(tag: K, text = "", className = ""): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.textContent = text;
  if (className) node.className = className;
  return node;
}

// Empty on purpose, not because the browser blocked them.
const LEFT_OUT: Record<string, string> = {
  pixelRatio: "(only counted on touch screens: page zoom changes it on computers)",
  memory: "(not available in this browser, or left out because Brave scrambles it)",
  cores: "(left out because Brave scrambles it)",
  heap: "(only Chrome-based browsers have it)",
};

function show(reading: Reading) {
  const value = reading.value.startsWith("data:") ? `drawing, ${reading.value.length} characters` : reading.value || LEFT_OUT[reading.key] || "(blocked or not available)";
  return value.length > 90 && !value.startsWith("(") ? `${value.slice(0, 90)}…` : value;
}

async function run() {
  if (!globalThis.crypto?.subtle) {
    $("status").textContent = "This page needs https (or localhost) to work out the prints.";
    return;
  }
  // The private check runs first and is timed on its own: in Chrome-based browsers it takes about
  // a second, once per tab, and shouldn't make the prints look slow.
  $("status").textContent = "Checking for a private window…";
  let started = performance.now();
  await privateWindow();
  const privateMs = Math.round(performance.now() - started);

  $("status").textContent = "Working out the prints…";
  started = performance.now();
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
  $("private").textContent = PRIVATE[now.privateWindow] ?? "Can't tell";
  $("automation").textContent = now.automation ? "Detected" : "Not detected";
  $("legacy").textContent = short(legacy);
  $("stable").textContent = short(now.stable);
  $("detail").textContent = short(now.detail);
  $("time").textContent = `${ms} ms (private check ${privateMs} ms)`;
  $("readings").replaceChildren(...now.readings.map((reading) => {
    const row = el("tr");
    const name = el("th", reading.key);
    name.scope = "row";
    row.append(name, el("td", reading.group, "group"), el("td", show(reading), "value"), el("td", `${reading.ms.toFixed(1)} ms`, "ms"));
    return row;
  }));
  $("status").hidden = true;
  $("app").hidden = false;

  const text = JSON.stringify(result);
  $("copy").addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(text);
      $("copy").textContent = "Copied";
      setTimeout(() => { $("copy").textContent = "Copy Result" }, 2000);
    } catch {
      const box = $<HTMLTextAreaElement>("mine");
      box.hidden = false;
      box.value = text;
      box.select();
      $("copy").textContent = "Copy It From the Box";
    }
  });
  $("compare").addEventListener("click", () => compare(result));
}

const isCode = (value: unknown) => typeof value === "string" && /^[0-9a-f]{0,32}$/.test(value);

/** A pasted result, checked field by field. Anything off makes it unreadable, never half-trusted. */
function readPasted(text: string): Result | null {
  try {
    const value = JSON.parse(text.trim()) as Result;
    if (value?.v !== 1 || typeof value.parts !== "object" || !value.parts) return null;
    if (![value.legacy, value.stable, value.detail].every(isCode)) return null;
    const parts: Record<string, string> = {};
    for (const [key, part] of Object.entries(value.parts).slice(0, 40)) {
      if (/^[a-zA-Z]{1,20}$/.test(key) && isCode(part)) parts[key] = part;
    }
    return {
      ...value,
      browser: String(value.browser ?? "").slice(0, 20),
      privateWindow: String(value.privateWindow ?? ""),
      parts,
    };
  } catch {
    return null;
  }
}

function compare(mine: Result) {
  const box = $<HTMLTextAreaElement>("other");
  const out = $("diff");
  const other = readPasted(box.value);
  if (!other) {
    out.replaceChildren(el("p", "That doesn't look like a result from this page. Paste the whole line.", "error"));
    box.setAttribute("aria-invalid", "true");
    box.focus();
    return;
  }
  box.removeAttribute("aria-invalid");

  const verdict = (a: string, b: string) => (a && a === b ? "Same" : a || b ? "Changed" : "Missing in both");
  const row = (label: string, a: string, b: string, strong = false) => {
    const answer = verdict(a, b);
    const tr = el("tr");
    const name = el("th", label);
    name.scope = "row";
    if (strong) name.className = "strong";
    tr.append(name, el("td", answer, answer === "Same" ? "same" : answer === "Changed" ? "changed" : "missing"));
    return tr;
  };

  // In plain words, the two answers step 1 needs.
  const sameStable = mine.stable !== "" && mine.stable === other.stable;
  // One window guessed private and the other not: the same phone, compared across windows.
  const acrossWindows = other.privateWindow !== mine.privateWindow;
  const summary = acrossWindows
    ? sameStable
      ? "The stable print held between the normal and the private window."
      : "The stable print changed between the windows. Write down which readings changed below."
    : sameStable
      ? "If these are two different phones, they share a stable print: a collision. Write down both models."
      : "The stable prints differ, as two different phones should.";

  const table = el("table");
  const body = el("tbody");
  body.append(
    row("Today's print", mine.legacy, other.legacy, true),
    row("Stable print", mine.stable, other.stable, true),
    row("Detail print", mine.detail, other.detail, true),
    ...[...new Set([...Object.keys(mine.parts), ...Object.keys(other.parts)])].map((key) => row(key, mine.parts[key] ?? "", other.parts[key] ?? "")),
  );
  table.append(body);
  out.replaceChildren(
    el("p", summary, "summary"),
    el("p", `Pasted: ${other.browser}, private window ${(PRIVATE[other.privateWindow] ?? "can't tell").toLowerCase()}. This one: ${mine.browser}, private window ${(PRIVATE[mine.privateWindow] ?? "can't tell").toLowerCase()}.`, "muted"),
    table,
  );
}

void run().catch(() => {
  $("status").textContent = "Something went wrong working out the prints. Reload to try again.";
});

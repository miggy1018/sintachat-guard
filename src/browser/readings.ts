// Every reading the prints are made of, each one small, synchronous where it can be, and safe to
// fail (it returns "" and the print goes on without it).
//
// Stable readings stay the same in a private window, so a device ban can hold in incognito.
// Detail readings are the ones some browsers scramble in private windows (or always, in Brave):
// canvas, audio and fonts. Which is which follows ThumbmarkJS's published private-window list
// (its stabilize: ['private'] rules); the readings themselves are written here, not copied.
// (miggy, 2026-12-21)

export type Group = "stable" | "detail";
export type Reading = { key: string; group: Group; value: string; ms: number };

type Nav = Navigator & { deviceMemory?: number; brave?: unknown };
const nav = () => navigator as Nav;

// ---- browser family ------------------------------------------------------------------------

/** The family, never the version, so prints survive browser updates. */
export function browserFamily(agent: string, brave = false): string {
  if (brave) return "brave";
  return /FBAN|FBAV|FB_IAB/.test(agent) ? "facebook"
    : /Instagram/.test(agent) ? "instagram"
    : /SamsungBrowser/.test(agent) ? "samsung"
    : /EdgA?\/|EdgiOS/.test(agent) ? "edge"
    : /OPR\/|Opera/.test(agent) ? "opera"
    : /Firefox|FxiOS/.test(agent) ? "firefox"
    : /Chrome|CriOS/.test(agent) ? "chrome"
    : /Safari/.test(agent) ? "safari"
    : "other";
}

export const isBrave = () => typeof nav().brave !== "undefined";
export const family = () => browserFamily(navigator.userAgent, isBrave());

// ---- stable --------------------------------------------------------------------------------

/** Graphics chip: the same in every window. Safari only says "Apple GPU". */
export function graphics(): string {
  try {
    const gl = document.createElement("canvas").getContext("webgl") as WebGLRenderingContext | null;
    if (!gl) return "";
    const info = gl.getExtension("WEBGL_debug_renderer_info");
    const parts = info
      ? [gl.getParameter(info.UNMASKED_VENDOR_WEBGL), gl.getParameter(info.UNMASKED_RENDERER_WEBGL)]
      : [gl.getParameter(gl.VENDOR), gl.getParameter(gl.RENDERER)];
    parts.push(gl.getParameter(gl.VERSION), gl.getParameter(gl.SHADING_LANGUAGE_VERSION));
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return parts.join("~");
  } catch {
    return "";
  }
}

/**
 * How the processor writes a NaN it made itself: x86 sets the sign bit, ARM doesn't. The NaN has
 * to come from arithmetic done at run time: a NaN written in the code is the same everywhere,
 * which is why the first version of this test read alike on every device. (miggy, 2026-12-21)
 */
export function floatTest(): string {
  try {
    const value = new Float32Array(1);
    const bytes = new Uint8Array(value.buffer);
    value[0] = Infinity;
    value[0] = (value[0] ?? 0) - (value[0] ?? 0);
    return String(bytes[3]);
  } catch {
    return "";
  }
}

/** Brave gives these random values, so they're left out there. */
export const memory = () => (isBrave() ? "" : String(nav().deviceMemory ?? ""));
export const cores = () => (isBrave() ? "" : String(navigator.hardwareConcurrency || ""));

/** Chrome-based browsers only. */
export function heapLimit(): string {
  const limit = (performance as Performance & { memory?: { jsHeapSizeLimit?: number } }).memory?.jsHeapSizeLimit;
  return limit ? String(limit) : "";
}

/** Sorted, so turning the phone doesn't change it. */
export const screenSize = () => `${[screen.width, screen.height].sort((a, b) => a - b).join("x")}@${screen.colorDepth}`;

/** On computers page zoom changes the pixel ratio, so it only counts on touch screens. */
export const pixelRatio = () => ((navigator.maxTouchPoints || 0) > 0 ? String(Math.round((window.devicePixelRatio || 1) * 100)) : "");

export const touchPoints = () => String(navigator.maxTouchPoints || 0);

export function timeZone(): string {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone || "" } catch { return "" }
}

/** Only the first: Chrome and Edge private windows may report fewer languages. */
export const firstLanguage = () => String((navigator.languages && navigator.languages[0]) || navigator.language || "").toLowerCase();

// ---- detail --------------------------------------------------------------------------------

/** The same drawing SintaChat's print uses today, so the two can be compared. */
export function canvas(): string {
  try {
    const element = document.createElement("canvas");
    element.width = 220;
    element.height = 40;
    const context = element.getContext("2d");
    if (!context) return "";
    const gradient = context.createLinearGradient(0, 0, 220, 40);
    gradient.addColorStop(0, "#920022");
    gradient.addColorStop(1, "#f2b01e");
    context.fillStyle = gradient;
    context.fillRect(0, 0, 220, 40);
    context.textBaseline = "top";
    context.font = "16px 'Arial'";
    context.fillStyle = "rgba(255,255,255,.8)";
    context.fillText("SintaChat ✿ 😊 ñ", 6, 4);
    context.font = "13px serif";
    context.fillStyle = "rgba(0,60,120,.6)";
    context.fillText("Kumusta 2026", 110, 22);
    context.beginPath();
    context.arc(200, 20, 14, 0, Math.PI * 1.6);
    context.stroke();
    return element.toDataURL();
  } catch {
    return "";
  }
}

/** A short rendered tone, the same one as today's print. Skipped if it takes over 700 ms. */
export async function audio(): Promise<string> {
  try {
    const Offline = window.OfflineAudioContext || (window as unknown as { webkitOfflineAudioContext?: typeof OfflineAudioContext }).webkitOfflineAudioContext;
    if (!Offline) return "";
    const context = new Offline(1, 5000, 44100);
    const tone = context.createOscillator();
    tone.type = "triangle";
    tone.frequency.value = 10000;
    const squeeze = context.createDynamicsCompressor();
    squeeze.threshold.value = -50;
    squeeze.knee.value = 40;
    squeeze.ratio.value = 12;
    tone.connect(squeeze);
    squeeze.connect(context.destination);
    tone.start(0);
    const rendered = await Promise.race([
      context.startRendering(),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 700)),
    ]);
    if (!rendered) return "";
    const samples = rendered.getChannelData(0);
    let sum = 0;
    for (let i = 4500; i < 5000; i++) sum += Math.abs(samples[i] ?? 0);
    return sum.toFixed(6);
  } catch {
    return "";
  }
}

// Common on phones and computers in the Philippines; a short list keeps it fast on low-end phones.
const FONTS = [
  "Arial", "Arial Black", "Calibri", "Cambria", "Comic Sans MS", "Consolas", "Courier New", "Georgia",
  "Helvetica", "Helvetica Neue", "Impact", "Lucida Console", "Palatino", "Segoe UI", "Tahoma",
  "Times New Roman", "Trebuchet MS", "Verdana", "Roboto", "Noto Sans", "Noto Serif", "Droid Sans",
  "SamsungOne", "Samsung Sans", "MiSans", "OPPOSans", "HarmonyOS Sans", "San Francisco", "SF Pro",
  "Avenir", "Menlo", "Monaco", "Ubuntu", "DejaVu Sans", "Liberation Sans",
];

/** Which of FONTS are installed, by measuring text against the plain fallbacks. */
export function fonts(): string {
  try {
    const context = document.createElement("canvas").getContext("2d");
    if (!context) return "";
    const sample = "mmmmmmmmmlli1WQ@#";
    const width = (font: string) => { context.font = `72px ${font}`; return context.measureText(sample).width };
    const bases = ["monospace", "serif", "sans-serif"].map((base) => [base, width(base)] as const);
    return FONTS.filter((name) => bases.some(([base, size]) => width(`'${name}',${base}`) !== size)).join(",");
  } catch {
    return "";
  }
}

// ---- all together --------------------------------------------------------------------------

const STABLE: Array<[string, () => string]> = [
  ["graphics", graphics],
  ["float", floatTest],
  ["memory", memory],
  ["heap", heapLimit],
  ["cores", cores],
  ["screen", screenSize],
  ["pixelRatio", pixelRatio],
  ["touch", touchPoints],
  ["timeZone", timeZone],
  ["language", firstLanguage],
  ["browser", family],
];

const DETAIL_SYNC: Array<[string, () => string]> = [
  ["canvas", canvas],
  ["fonts", fonts],
];

const timed = (key: string, group: Group, read: () => string): Reading => {
  const start = performance.now();
  const value = read();
  return { key, group, value, ms: performance.now() - start };
};

/** Every reading, with how long each took. Runs once; nothing stays running after. */
export async function collectReadings(): Promise<Reading[]> {
  const out = STABLE.map(([key, read]) => timed(key, "stable", read));
  out.push(...DETAIL_SYNC.map(([key, read]) => timed(key, "detail", read)));
  const start = performance.now();
  const value = await audio();
  out.push({ key: "audio", group: "detail", value, ms: performance.now() - start });
  return out;
}

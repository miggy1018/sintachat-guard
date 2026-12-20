// Two browser-side hints for the Device Check card. Both are guesses and are shown as guesses:
// "Likely", never certain, and neither ever blocks anyone. (miggy, 2026-12-21)

export type PrivateGuess = "likely" | "unlikely" | "unknown";

/** The engine decides which test works, not the brand: every iPhone browser is WebKit. */
export function engine(agent: string): "chromium" | "webkit" | "gecko" | "other" {
  if (/Firefox\//.test(agent)) return "gecko";
  if (/Chrome\/|Chromium\//.test(agent)) return "chromium";
  if (/AppleWebKit\//.test(agent)) return "webkit";
  return "other";
}

/**
 * Chrome-based browsers keep an incognito window's IndexedDB in memory, so asking for a
 * "strict" save (wait for the disk) costs no more than a "relaxed" one. On disk it costs clearly
 * more. The ratio of the two is compared, not the times, so fast and slow phones read the same.
 * Idea and threshold from detectIncognito (MIT), which calibrated it on 18 Android phones and
 * desktop; written here, not copied. Chrome stopped giving incognito a smaller storage quota,
 * which is why the older quota test read "Not likely" in incognito. (miggy, 2026-12-21)
 */
async function chromiumPrivate(): Promise<PrivateGuess> {
  const name = `sg-probe-${Math.random().toString(36).slice(2)}`;
  const db = await new Promise<IDBDatabase | null>((resolve) => {
    try {
      const request = indexedDB.open(name, 1);
      request.onupgradeneeded = () => request.result.createObjectStore("s");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  if (!db) return "unknown";
  const cleanUp = () => { db.close(); indexedDB.deleteDatabase(name) };
  try {
    // Older engines ignore the durability hint, and then the test means nothing.
    const probe = db.transaction("s", "readwrite", { durability: "strict" });
    const honored = probe.durability === "strict";
    probe.abort();
    if (!honored) { cleanUp(); return "unknown" }

    const payload = new Uint8Array(16384);
    // One save at a time, so the engine can't batch the strict ones together.
    const saves = (durability: IDBTransactionDurability) => new Promise<number>((resolve, reject) => {
      const start = performance.now();
      let done = 0;
      const next = () => {
        if (done === 15) return resolve(performance.now() - start);
        const transaction = db.transaction("s", "readwrite", { durability });
        transaction.objectStore("s").put(payload, done++);
        transaction.oncomplete = next;
        transaction.onerror = transaction.onabort = () => reject(transaction.error);
      };
      next();
    });

    const start = performance.now();
    await saves("relaxed"); await saves("strict"); // warm-up, not counted
    const ratios: number[] = [];
    // At least 7 rounds, at most 15, and stop after about a second on slow phones.
    for (let round = 0; round < 15; round++) {
      const relaxed = await saves("relaxed");
      const strict = await saves("strict");
      ratios.push(relaxed > 0 ? strict / relaxed : Infinity);
      if (ratios.length >= 7 && performance.now() - start >= 1000) break;
    }
    ratios.sort((a, b) => a - b);
    const middle = ratios[ratios.length >> 1] ?? Infinity;
    return middle < 1.3 ? "likely" : "unlikely";
  } catch {
    return "unknown";
  } finally {
    cleanUp();
  }
}

/** Firefox and Safari both refuse the private file system in private windows, with their own error. */
async function fileSystemPrivate(expected: string): Promise<PrivateGuess> {
  const storage = navigator.storage as StorageManager & { getDirectory?: () => Promise<unknown> };
  if (typeof storage?.getDirectory !== "function") return "unknown";
  try {
    await storage.getDirectory();
    return "unlikely";
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return message.includes(expected) ? "likely" : "unknown";
  }
}

const KEY = "sg-private";

/**
 * Is this a private window? Worked out once per tab and kept in sessionStorage, which a private
 * window starts without anyway, so the Chrome test's second of saves happens once, not on every
 * page. (miggy, 2026-12-21)
 */
export async function privateWindow(): Promise<PrivateGuess> {
  try {
    const kept = sessionStorage.getItem(KEY);
    if (kept === "likely" || kept === "unlikely") return kept;
  } catch { /* storage blocked */ }
  let guess: PrivateGuess = "unknown";
  try {
    const kind = engine(navigator.userAgent);
    guess = kind === "chromium" ? await chromiumPrivate()
      : kind === "gecko" ? await fileSystemPrivate("Security error")
      : kind === "webkit" ? await fileSystemPrivate("unknown transient reason")
      : "unknown";
  } catch {
    guess = "unknown";
  }
  try { if (guess !== "unknown") sessionStorage.setItem(KEY, guess) } catch { /* storage blocked */ }
  return guess;
}

/** Signs of a script driving the browser instead of a person. */
export function automation(): boolean {
  try {
    const win = window as unknown as Record<string, unknown>;
    if (navigator.webdriver) return true;
    if (/HeadlessChrome|PhantomJS|Electron\//.test(navigator.userAgent)) return true;
    if (win._phantom || win.callPhantom || win.__nightmare || win.domAutomation || win.domAutomationController) return true;
    return Object.keys(document).some((key) => key.startsWith("$cdc_") || key.startsWith("__webdriver"));
  } catch {
    return false;
  }
}

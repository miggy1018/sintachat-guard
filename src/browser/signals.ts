// Two browser-side hints for the Device Check card. Both are guesses and are shown as guesses:
// "Likely", never certain, and neither ever blocks anyone. (miggy, 2026-12-21)

import { family, heapLimit } from "./readings";

export type PrivateGuess = "likely" | "unlikely" | "unknown";

/**
 * Is this a private window? Each browser gives itself away differently:
 *   Chrome-based  a private window gets a small storage quota, under about twice the memory limit
 *   Firefox       private windows have no service workers
 *   Safari        the origin private file system refuses to open
 */
export async function privateWindow(): Promise<PrivateGuess> {
  try {
    const kind = family();
    if (kind === "firefox") return "serviceWorker" in navigator ? "unlikely" : "likely";
    if (kind === "safari") {
      const storage = navigator.storage as StorageManager & { getDirectory?: () => Promise<unknown> };
      if (!storage?.getDirectory) return "unknown";
      try { await storage.getDirectory(); return "unlikely" } catch { return "likely" }
    }
    if (["chrome", "edge", "opera", "samsung", "brave"].includes(kind) && navigator.storage?.estimate) {
      const { quota } = await navigator.storage.estimate();
      if (!quota) return "unknown";
      const limit = Number(heapLimit()) || 1024 * 1024 * 1024;
      return quota < limit * 2 ? "likely" : "unlikely";
    }
    return "unknown";
  } catch {
    return "unknown";
  }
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

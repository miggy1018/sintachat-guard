// SintaChat's print as it is today (apps/web/src/lib/device/deviceCodes.ts, devicePrint), kept
// here unchanged only so the step 1 test kit can show it next to the new prints. Not for use in
// the app. Remove with the old system (plan step 7). (miggy, 2026-12-21)

import { audio, browserFamily, canvas } from "./readings";
import { sha32 } from "./prints";

function legacyGraphics(): string {
  try {
    const gl = document.createElement("canvas").getContext("webgl") as WebGLRenderingContext | null;
    if (!gl) return "";
    const info = gl.getExtension("WEBGL_debug_renderer_info");
    const text = info
      ? `${gl.getParameter(info.UNMASKED_VENDOR_WEBGL)}~${gl.getParameter(info.UNMASKED_RENDERER_WEBGL)}`
      : `${gl.getParameter(gl.VENDOR)}~${gl.getParameter(gl.RENDERER)}`;
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return text;
  } catch {
    return "";
  }
}

export async function legacyPrint(): Promise<string> {
  const parts = [
    canvas(),
    legacyGraphics(),
    await audio(),
    [screen.width, screen.height].sort((a, b) => a - b).join("x"),
    screen.colorDepth,
    Math.round((window.devicePixelRatio || 1) * 100),
    navigator.hardwareConcurrency || 0,
    (navigator as Navigator & { deviceMemory?: number }).deviceMemory || 0,
    navigator.maxTouchPoints || 0,
    Intl.DateTimeFormat().resolvedOptions().timeZone || "",
    (navigator.languages || [navigator.language]).join(","),
    browserFamily(navigator.userAgent),
  ].join("|");
  return sha32(`sintachat-print|${parts}`);
}

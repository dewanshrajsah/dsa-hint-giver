function parseRgbLuminance(bg: string): number | null {
  const match = bg.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*([\d.]+))?\s*\)/i);
  if (!match) return null;
  const alpha = match[4] !== undefined ? Number(match[4]) : 1;
  if (Number.isNaN(alpha) || alpha < 0.2) {
    return null;
  }
  const r = Number(match[1]) / 255;
  const g = Number(match[2]) / 255;
  const b = Number(match[3]) / 255;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function detectDarkTheme(doc: Document = document, win: Window = window): boolean {
  try {
    const bodyBg = win.getComputedStyle(doc.body).backgroundColor;
    const bodyLum = parseRgbLuminance(bodyBg);
    if (bodyLum !== null) {
      if (bodyLum < 0.4) return true;
      if (bodyLum > 0.6) return false;
    }
    const rootBg = win.getComputedStyle(doc.documentElement).backgroundColor;
    const rootLum = parseRgbLuminance(rootBg);
    if (rootLum !== null) {
      if (rootLum < 0.4) return true;
      if (rootLum > 0.6) return false;
    }
  } catch {
    // Fall back to prefers-color-scheme
  }

  return Boolean(win.matchMedia?.("(prefers-color-scheme: dark)")?.matches);
}

export function isContestUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.toLowerCase();
    const path = parsed.pathname.toLowerCase();

    if (host.includes("codeforces")) {
      return /^\/(contest|gym)\//.test(path);
    }
    return /\/contest(s)?(\/|$)/.test(path);
  } catch {
    return false;
  }
}

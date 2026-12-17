import { cleanDomText } from "./cleanDomText";

const STRONG_KEYWORDS: RegExp[] = [
  /\bInput\b/,
  /\bOutput\b/,
  /\bConstraints\b/i,
  /\bExample\s*\d*\b/i,
  /\bSample\s+(Input|Output)\b/i,
  /\bNote\b/,
  /1\s*≤/,
  /10\s*\^\s*\d+/,
  /10[⁰¹²³⁴⁵⁶⁷⁸⁹]+/,
  /\btest\s*cases?\b/i,
];

const SUPPORTING_KEYWORDS: RegExp[] = [
  /\bGiven\b/,
  /\bReturn\b/,
  /\bintegers?\b/i,
  /\barray\b/i,
  /\bsubstring\b/i,
  /\btime\s+limit\b/i,
  /\bmemory\s+limit\b/i,
];

const PENALIZED_ANCESTOR_SELECTOR =
  "nav, header, footer, aside, [class*='sidebar' i], [id*='sidebar' i], [class*='comment' i], [id*='comment' i], .monaco-editor, .CodeMirror, .ace_editor, textarea";

const PENALIZED_DESCENDANT_SELECTOR =
  "nav, header, footer, aside, [class*='sidebar' i], [class*='comment' i], .monaco-editor, .CodeMirror, .ace_editor, textarea";

export interface FallbackCandidate {
  element: Element;
  text: string;
  score: number;
}

export function extractWithFallback(doc: Document, maxChars = 6000): string | null {
  const candidates = Array.from(
    doc.querySelectorAll("article, main, section, div")
  );

  let best: FallbackCandidate | null = null;

  for (const el of candidates) {
    if (el.closest(PENALIZED_ANCESTOR_SELECTOR)) {
      continue;
    }

    const rawLen = (el.textContent ?? "").trim().length;
    if (rawLen < 120 || rawLen > 20000) {
      continue;
    }

    const text = cleanDomText(el, maxChars);
    const len = text.length;
    if (len < 80) {
      continue;
    }

    let score = 0;

    // Length sweet spot 300-8000
    if (len >= 300 && len <= 8000) {
      score += 20;
    } else if (len >= 150 && len < 300) {
      score += 5;
    } else if (len > 8000) {
      score -= 10;
    }

    // Coding-problem keyword hits
    let strongHits = 0;
    for (const re of STRONG_KEYWORDS) {
      if (re.test(text)) {
        strongHits += 1;
        score += 12;
      }
    }
    for (const re of SUPPORTING_KEYWORDS) {
      if (re.test(text)) {
        score += 4;
      }
    }

    // Require at least 2 strong coding-problem keywords so random articles are rejected
    if (strongHits < 2) {
      continue;
    }

    // Paragraph / list / pre density
    const blockCount = el.querySelectorAll("p, li, pre").length;
    const density = blockCount / Math.max(1, len / 250);
    score += Math.min(15, Math.round(density * 5));

    // Penalize containers wrapping nav/comments/code editors
    const penalizedChildren = el.querySelectorAll(PENALIZED_DESCENDANT_SELECTOR).length;
    score -= penalizedChildren * 8;

    // Prefer tighter containers over outer wrappers on ties
    score -= Math.floor(el.querySelectorAll("div").length * 0.25);

    if (score >= 30 && (!best || score > best.score)) {
      best = { element: el, text, score };
    }
  }

  return best ? best.text : null;
}

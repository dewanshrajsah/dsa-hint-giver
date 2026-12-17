import type { ProblemPayload } from "../../shared/types";
import { SITE_ADAPTERS, type SiteAdapter } from "./adapters.config";
import { cleanDomText } from "./cleanDomText";
import { extractWithFallback } from "./fallback";
import { extractUserCode } from "./userCode";

const MIN_STATEMENT_CHARS = 80;
const MIN_SELECTION_CHARS = 40;
const MAX_STATEMENT_CHARS = 6000;

export type ExtractResult =
  | {
      ok: true;
      problem: ProblemPayload;
      userCode: string | null;
      source: "selection" | "adapter" | "fallback";
    }
  | {
      ok: false;
      errorCode: "NO_PROBLEM_FOUND";
      message: string;
    };

export interface ExtractOptions {
  includeUserCode?: boolean;
  doc?: Document;
  win?: Window;
  url?: string;
}

function findAdapter(hostname: string): SiteAdapter | null {
  return SITE_ADAPTERS.find((adapter) => adapter.hostMatch.test(hostname)) ?? null;
}

function pickFirstText(doc: Document, selectors: string[], maxChars: number): string | null {
  for (const selector of selectors) {
    const el = doc.querySelector(selector);
    if (!el) continue;
    const text = cleanDomText(el, maxChars);
    if (text.length > 0) {
      return text;
    }
  }
  return null;
}

function pickJoinedText(doc: Document, selectors: string[], maxChars: number): string | null {
  const chunks: string[] = [];
  for (const selector of selectors) {
    const nodes = Array.from(doc.querySelectorAll(selector));
    if (nodes.length === 0) continue;
    for (const node of nodes) {
      const text = cleanDomText(node, maxChars);
      if (text) chunks.push(text);
    }
    if (chunks.length > 0) break;
  }
  if (chunks.length === 0) return null;
  const joined = chunks.join("\n\n");
  return joined.length > maxChars ? joined.slice(0, maxChars).trimEnd() : joined;
}

export function extractProblem(options: ExtractOptions = {}): ExtractResult {
  const doc = options.doc ?? document;
  const win = options.win ?? window;
  const currentUrl = options.url ?? win.location.href;
  const includeUserCode = options.includeUserCode ?? false;

  let hostname = "";
  try {
    hostname = new URL(currentUrl).hostname;
  } catch {
    hostname = win.location?.hostname ?? "";
  }

  const adapter = findAdapter(hostname);
  const platform = adapter?.id ?? (hostname || "unknown");

  const title =
    (adapter ? pickFirstText(doc, adapter.titleSelectors, 300) : null) ??
    (doc.querySelector("h1")?.textContent?.trim() ||
      doc.title.trim() ||
      "Untitled Problem");

  const constraints = adapter
    ? pickJoinedText(doc, adapter.constraintsSelectors, 4000)
    : null;
  const examples = adapter
    ? pickJoinedText(doc, adapter.examplesSelectors, 4000)
    : null;
  const userCode = includeUserCode
    ? extractUserCode(doc, adapter?.codeEditorSelectors ?? [], 6000)
    : null;

  // Priority 3 (checked first as manual user override): selected text >= 40 chars
  const selectedText = win.getSelection?.()?.toString().trim() ?? "";
  if (selectedText.length >= MIN_SELECTION_CHARS) {
    const statement =
      selectedText.length > MAX_STATEMENT_CHARS
        ? selectedText.slice(0, MAX_STATEMENT_CHARS).trimEnd()
        : selectedText;
    return {
      ok: true,
      source: "selection",
      userCode,
      problem: {
        platform,
        url: currentUrl,
        title,
        statement,
        constraints,
        examples,
      },
    };
  }

  // Priority 1: Site adapter
  if (adapter) {
    const adapterStatement = pickFirstText(
      doc,
      adapter.statementSelectors,
      MAX_STATEMENT_CHARS
    );
    if (adapterStatement && adapterStatement.length >= MIN_STATEMENT_CHARS) {
      return {
        ok: true,
        source: "adapter",
        userCode,
        problem: {
          platform,
          url: currentUrl,
          title,
          statement: adapterStatement,
          constraints,
          examples,
        },
      };
    }
  }

  // Priority 2: Generic fallback
  const fallbackStatement = extractWithFallback(doc, MAX_STATEMENT_CHARS);
  if (fallbackStatement && fallbackStatement.length >= MIN_STATEMENT_CHARS) {
    return {
      ok: true,
      source: "fallback",
      userCode,
      problem: {
        platform,
        url: currentUrl,
        title,
        statement: fallbackStatement,
        constraints,
        examples,
      },
    };
  }

  return {
    ok: false,
    errorCode: "NO_PROBLEM_FOUND",
    message: "Couldn't find the problem; select the statement text and try again.",
  };
}

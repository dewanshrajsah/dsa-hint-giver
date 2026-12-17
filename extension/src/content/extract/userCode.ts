interface MonacoModelLike {
  getValue?: () => string;
}

interface MonacoGlobalLike {
  editor?: {
    getModels?: () => MonacoModelLike[];
  };
}

const DEFAULT_EDITOR_SELECTORS = [
  ".monaco-editor .view-lines",
  ".CodeMirror .CodeMirror-code",
  ".ace_editor .ace_content",
  "textarea",
];

function capCode(code: string, maxChars: number): string | null {
  const trimmed = code.trim();
  if (!trimmed) return null;
  return trimmed.length > maxChars ? trimmed.slice(0, maxChars) : trimmed;
}

export function extractUserCode(
  doc: Document,
  adapterSelectors: string[] = [],
  maxChars = 6000
): string | null {
  // 1. Try Monaco model API if exposed in the page context
  try {
    const monacoRef = (globalThis as { monaco?: MonacoGlobalLike }).monaco;
    const models = monacoRef?.editor?.getModels?.();
    if (Array.isArray(models) && models.length > 0) {
      const value = models[0]?.getValue?.();
      if (typeof value === "string") {
        const capped = capCode(value, maxChars);
        if (capped) return capped;
      }
    }
  } catch {
    // Ignore cross-world access errors
  }

  // 2. Fall back to DOM text from adapter selectors then standard editor selectors
  const selectors = [...adapterSelectors, ...DEFAULT_EDITOR_SELECTORS];
  for (const selector of selectors) {
    const el = doc.querySelector(selector);
    if (!el) continue;

    if (el.tagName.toUpperCase() === "TEXTAREA") {
      const val = (el as HTMLTextAreaElement).value ?? el.textContent ?? "";
      const capped = capCode(val, maxChars);
      if (capped) return capped;
      continue;
    }

    const lines = el.querySelectorAll(".view-line, .CodeMirror-line, .ace_line");
    if (lines.length > 0) {
      const joined = Array.from(lines)
        .map((line) => line.textContent ?? "")
        .join("\n");
      const capped = capCode(joined, maxChars);
      if (capped) return capped;
    }

    const raw = el.textContent ?? "";
    const capped = capCode(raw, maxChars);
    if (capped) return capped;
  }

  return null;
}

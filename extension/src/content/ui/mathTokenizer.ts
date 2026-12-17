const MATH_TOKEN_RE = /(O\([^)]+\)|10[⁰¹²³⁴⁵⁶⁷⁸⁹]+|10\^\d+|[≤≥≠²³√Σ])/g;
const BACKTICK_SPAN_RE = /`([^`]+)`/g;

function appendMathSegment(text: string, container: HTMLElement): void {
  let lastIndex = 0;
  MATH_TOKEN_RE.lastIndex = 0;

  let match: RegExpExecArray | null;
  while ((match = MATH_TOKEN_RE.exec(text)) !== null) {
    if (match.index > lastIndex) {
      container.appendChild(
        document.createTextNode(text.slice(lastIndex, match.index))
      );
    }
    const span = document.createElement("span");
    span.className = "hb-math";
    span.textContent = match[0];
    container.appendChild(span);
    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < text.length) {
    container.appendChild(document.createTextNode(text.slice(lastIndex)));
  }
}

/**
 * Render plain text safely using text nodes, <span class="hb-code"> for matched
 * single-backtick spans, and <span class="hb-math"> for math tokens outside backticks.
 * Never uses innerHTML.
 */
export function renderMathText(text: string, container: HTMLElement): void {
  container.replaceChildren();
  let lastIndex = 0;
  BACKTICK_SPAN_RE.lastIndex = 0;

  let match: RegExpExecArray | null;
  while ((match = BACKTICK_SPAN_RE.exec(text)) !== null) {
    if (match.index > lastIndex) {
      appendMathSegment(text.slice(lastIndex, match.index), container);
    }
    const codeSpan = document.createElement("span");
    codeSpan.className = "hb-code";
    codeSpan.textContent = match[1];
    container.appendChild(codeSpan);
    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < text.length) {
    appendMathSegment(text.slice(lastIndex), container);
  }
}

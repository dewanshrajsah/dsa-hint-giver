const BLOCK_TAGS = new Set([
  "ADDRESS",
  "ARTICLE",
  "ASIDE",
  "BLOCKQUOTE",
  "DD",
  "DIV",
  "DL",
  "DT",
  "FIELDSET",
  "FIGCAPTION",
  "FIGURE",
  "FOOTER",
  "FORM",
  "H1",
  "H2",
  "H3",
  "H4",
  "H5",
  "H6",
  "HEADER",
  "HR",
  "LI",
  "MAIN",
  "NAV",
  "OL",
  "P",
  "PRE",
  "SECTION",
  "TABLE",
  "TR",
  "UL",
]);

const SKIP_TAGS = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE"]);

const TEXT_NODE = 3;
const ELEMENT_NODE = 1;

function walkNode(node: Node, out: string[]): void {
  if (node.nodeType === TEXT_NODE) {
    out.push(node.textContent ?? "");
    return;
  }
  if (node.nodeType !== ELEMENT_NODE) {
    return;
  }

  const el = node as Element;
  const tag = el.tagName.toUpperCase();
  if (SKIP_TAGS.has(tag)) {
    return;
  }

  if (tag === "BR") {
    out.push("\n");
    return;
  }

  if (tag === "SUP") {
    const inner = (el.textContent ?? "").trim();
    if (inner) {
      out.push(`^${inner}`);
    }
    return;
  }

  if (tag === "SUB") {
    const inner = (el.textContent ?? "").trim();
    if (inner) {
      out.push(`_${inner}`);
    }
    return;
  }

  const isBlock = BLOCK_TAGS.has(tag);
  if (isBlock) {
    out.push("\n");
  }

  for (const child of Array.from(el.childNodes)) {
    walkNode(child, out);
  }

  if (isBlock) {
    out.push("\n");
  }
}

export function cleanDomText(el: Element, maxChars = 6000): string {
  const parts: string[] = [];
  walkNode(el, parts);

  const lines = parts
    .join("")
    .split("\n")
    .map((line) => line.replace(/[ \t\r]+/g, " ").trim());

  const collapsed: string[] = [];
  let lastWasEmpty = true;
  for (const line of lines) {
    if (line.length === 0) {
      if (!lastWasEmpty) {
        collapsed.push("");
        lastWasEmpty = true;
      }
    } else {
      collapsed.push(line);
      lastWasEmpty = false;
    }
  }

  const result = collapsed.join("\n").trim();
  return result.length > maxChars ? result.slice(0, maxChars).trimEnd() : result;
}

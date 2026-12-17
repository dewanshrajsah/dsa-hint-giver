import { getStoredSettings } from "../../shared/storage";
import { MAX_LEVEL } from "../../shared/types";
import type { ExtensionMessage, GetHintResponse } from "../../shared/types";
import { extractProblem } from "../extract";
import { renderMathText } from "./mathTokenizer";
import { HINTBAR_STYLES } from "./styles";
import { detectDarkTheme, isContestUrl } from "./theme";

interface HintEntry {
  level: number;
  text: string;
  flagged: boolean;
}

export class HintBarUI {
  private readonly host: HTMLDivElement;
  private readonly shadow: ShadowRoot;
  private readonly root: HTMLDivElement;

  private expanded = false;
  private loading = false;
  private confirmStrongHint = false;
  private contestDismissed = false;
  private errorMessage: string | null = null;
  private hints: HintEntry[] = [];
  private offsetX = 0;
  private lastRequestAt = 0;
  private activeSelectionOverride: string | null = null;

  constructor() {
    this.host = document.createElement("div");
    this.host.id = "hintbar-shadow-host";
    this.host.setAttribute("aria-label", "O(hints) hint panel");
    this.host.style.cssText =
      "position:fixed;top:12px;left:50%;transform:translateX(-50%);z-index:2147483647;pointer-events:none;";

    this.shadow = this.host.attachShadow({ mode: "closed" });

    const styleEl = document.createElement("style");
    styleEl.textContent = HINTBAR_STYLES;
    this.shadow.appendChild(styleEl);

    this.root = document.createElement("div");
    this.root.className = "hb-root";
    this.shadow.appendChild(this.root);

    this.applyTheme();
    void this.restorePosition();
    this.render();
    this.bindKeyboardShortcuts();
    this.bindSelectionWatcher();

    document.documentElement.appendChild(this.host);
  }

  public toggle(): void {
    if (!this.expanded) {
      this.expanded = true;
      if (this.hints.length === 0 && !this.loading && !this.errorMessage) {
        this.render();
        void this.requestNextHint();
        return;
      }
    } else {
      this.expanded = false;
    }
    this.render();
  }

  public resetForNewProblem(): void {
    this.hints = [];
    this.loading = false;
    this.confirmStrongHint = false;
    this.errorMessage = null;
    this.expanded = false;
    this.activeSelectionOverride = null;
    this.applyTheme();
    this.render();
  }

  private bindSelectionWatcher(): void {
    document.addEventListener("selectionchange", () => {
      if (this.hints.length === 0) return;
      const selected = window.getSelection?.()?.toString().trim() ?? "";
      if (selected.length >= 40 && selected !== this.activeSelectionOverride) {
        this.hints = [];
        this.confirmStrongHint = false;
        this.errorMessage = null;
        this.activeSelectionOverride = selected;
        this.render();
      }
    });
  }

  private applyTheme(): void {
    const dark = detectDarkTheme(document, window);
    this.root.dataset.theme = dark ? "dark" : "light";
  }

  private posStorageKey(): string {
    return `hintbar_pos_${window.location.hostname}`;
  }

  private async restorePosition(): Promise<void> {
    try {
      const key = this.posStorageKey();
      const stored = await chrome.storage.local.get(key);
      const val = stored[key];
      if (typeof val === "number" && Number.isFinite(val)) {
        this.offsetX = this.clampOffset(val);
        this.updateHostTransform();
      }
    } catch {
      // Ignore storage errors in restricted contexts
    }
  }

  private async savePosition(x: number): Promise<void> {
    try {
      await chrome.storage.local.set({ [this.posStorageKey()]: x });
    } catch {
      // Ignore
    }
  }

  private clampOffset(x: number): number {
    const maxOffset = Math.max(0, window.innerWidth / 2 - 80);
    return Math.max(-maxOffset, Math.min(maxOffset, x));
  }

  private updateHostTransform(): void {
    this.host.style.transform = `translateX(calc(-50% + ${Math.round(this.offsetX)}px))`;
  }

  private bindKeyboardShortcuts(): void {
    window.addEventListener("keydown", (e: KeyboardEvent) => {
      if (e.altKey && (e.key === "h" || e.key === "H")) {
        e.preventDefault();
        this.toggle();
        return;
      }
      if (e.altKey && (e.key === "n" || e.key === "N")) {
        e.preventDefault();
        if (!this.expanded) {
          this.expanded = true;
        }
        void this.handleNextClick();
        return;
      }
      if (e.key === "Escape" && this.expanded) {
        if (this.confirmStrongHint) {
          this.confirmStrongHint = false;
          this.render();
          return;
        }
        this.expanded = false;
        this.render();
      }
    });
  }

  private async handleNextClick(): Promise<void> {
    const now = Date.now();
    if (this.loading || this.hints.length >= MAX_LEVEL || now - this.lastRequestAt < 400) {
      return;
    }
    const nextLevel = this.hints.length + 1;
    if (nextLevel === MAX_LEVEL - 1 && !this.confirmStrongHint) {
      this.confirmStrongHint = true;
      this.render();
      return;
    }
    this.confirmStrongHint = false;
    await this.requestNextHint();
  }

  private async requestNextHint(): Promise<void> {
    const now = Date.now();
    if (this.loading || this.hints.length >= MAX_LEVEL || now - this.lastRequestAt < 400) {
      return;
    }
    this.lastRequestAt = now;

    this.loading = true;
    this.errorMessage = null;
    this.render();

    try {
      const settings = await getStoredSettings();
      const extracted = extractProblem({
        includeUserCode: settings.sendUserCode,
      });

      if (!extracted.ok) {
        this.loading = false;
        this.errorMessage = extracted.message;
        this.render();
        return;
      }

      if (
        extracted.source === "selection" &&
        this.hints.length > 0 &&
        extracted.problem.statement !== this.activeSelectionOverride
      ) {
        this.hints = [];
      }
      this.activeSelectionOverride =
        extracted.source === "selection" ? extracted.problem.statement : null;

      const nextLevel = this.hints.length + 1;
      const res = (await chrome.runtime.sendMessage({
        type: "GET_HINT",
        payload: {
          problem: extracted.problem,
          level: nextLevel,
          previousHints: this.hints.map((h) => h.text).slice(0, MAX_LEVEL - 1),
          userCode: extracted.userCode,
        },
      } satisfies ExtensionMessage)) as GetHintResponse;

      this.loading = false;
      if (!res.ok) {
        this.errorMessage = this.formatBackendError(res.code, res.error, res.errorCode);
        this.render();
        return;
      }

      this.hints.push({
        level: res.level,
        text: res.hint,
        flagged: res.flagged,
      });
      this.render();
    } catch {
      this.loading = false;
      this.errorMessage = "Cannot reach O(hints) backend. Check that the server is running.";
      this.render();
    }
  }

  private formatBackendError(code: number, fallback: string, errorCode?: string): string {
    if (code === 0) {
      return "Cannot reach O(hints) backend. Check that the server is running.";
    }
    if (code === 502 || errorCode === "LLM_UNAVAILABLE") {
      return "The hint service is temporarily unavailable. Try again in a minute.";
    }
    if (code === 429) {
      return "Rate limit reached. Take a breather and try again shortly.";
    }
    if (code >= 500) {
      return `Server error (${code}). Please try again.`;
    }
    return fallback || `Request failed (${code}).`;
  }

  private createBulbSvg(): SVGSVGElement {
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "2");
    svg.setAttribute("class", "hb-bulb");
    const path = document.createElementNS(ns, "path");
    path.setAttribute(
      "d",
      "M9 18h6M10 22h4M12 2a7 7 0 0 0-4 12.7c.6.5 1 1.3 1 2.3h6c0-1 .4-1.8 1-2.3A7 7 0 0 0 12 2z"
    );
    svg.appendChild(path);
    return svg;
  }

  private renderPill(): void {
    const pill = document.createElement("button");
    pill.type = "button";
    pill.className = "hb-pill";
    pill.setAttribute("aria-label", "Open O(hints) (Alt+H)");
    const label = document.createElement("span");
    label.className = "hb-pill-label";
    label.textContent = "O(hints)";
    pill.append(this.createBulbSvg(), label);

    let dragging = false;
    let moved = false;
    let startX = 0;
    let baseOffset = 0;

    pill.addEventListener("pointerdown", (e: PointerEvent) => {
      if (e.button !== 0) return;
      dragging = true;
      moved = false;
      startX = e.clientX;
      baseOffset = this.offsetX;
      pill.setPointerCapture(e.pointerId);
    });

    pill.addEventListener("pointermove", (e: PointerEvent) => {
      if (!dragging) return;
      const dx = e.clientX - startX;
      if (Math.abs(dx) > 4) {
        moved = true;
      }
      if (moved) {
        this.offsetX = this.clampOffset(baseOffset + dx);
        this.updateHostTransform();
      }
    });

    pill.addEventListener("pointerup", (e: PointerEvent) => {
      if (!dragging) return;
      dragging = false;
      if (pill.hasPointerCapture(e.pointerId)) {
        pill.releasePointerCapture(e.pointerId);
      }
      if (moved) {
        void this.savePosition(this.offsetX);
      } else {
        this.toggle();
      }
    });

    this.root.appendChild(pill);
  }

  private renderCard(): void {
    const card = document.createElement("div");
    card.className = "hb-card";
    card.setAttribute("role", "region");
    card.setAttribute("aria-label", "O(hints) hint panel");

    // Header
    const header = document.createElement("div");
    header.className = "hb-header";

    const left = document.createElement("div");
    left.className = "hb-header-left";
    left.append(this.createBulbSvg(), document.createTextNode("O(hints)"));

    const dots = document.createElement("span");
    dots.className = "hb-dots";
    const levelLabelText = `Hint ${this.hints.length} of ${MAX_LEVEL}`;
    dots.setAttribute("aria-label", levelLabelText);
    for (let i = 1; i <= MAX_LEVEL; i++) {
      const dot = document.createElement("span");
      dot.className = "hb-dot";
      if (i <= this.hints.length) dot.classList.add("filled");
      if (i >= MAX_LEVEL - 1) dot.classList.add("strong");
      dots.appendChild(dot);
    }
    left.appendChild(dots);

    const levelLabel = document.createElement("span");
    levelLabel.className = "hb-level-label";
    levelLabel.textContent = levelLabelText;
    left.appendChild(levelLabel);

    if (this.hints.length >= MAX_LEVEL - 1 || this.confirmStrongHint) {
      const badge = document.createElement("span");
      badge.className = "hb-strong-badge";
      badge.textContent = "Strong hint";
      left.appendChild(badge);
    }

    const actions = document.createElement("div");
    actions.className = "hb-header-actions";

    const gearBtn = document.createElement("button");
    gearBtn.type = "button";
    gearBtn.className = "hb-icon-btn";
    gearBtn.title = "O(hints) Options";
    gearBtn.setAttribute("aria-label", "Open O(hints) Options");
    gearBtn.textContent = "⚙";
    gearBtn.addEventListener("click", () => {
      void chrome.runtime.sendMessage({ type: "OPEN_OPTIONS" } satisfies ExtensionMessage);
    });

    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "hb-icon-btn";
    closeBtn.title = "Collapse (Esc)";
    closeBtn.setAttribute("aria-label", "Collapse O(hints)");
    closeBtn.textContent = "×";
    closeBtn.addEventListener("click", () => {
      this.expanded = false;
      this.render();
    });

    actions.append(gearBtn, closeBtn);
    header.append(left, actions);
    card.appendChild(header);

    // Contest guard banner
    if (!this.contestDismissed && isContestUrl(window.location.href)) {
      const banner = document.createElement("div");
      banner.className = "hb-contest-banner";
      const msg = document.createElement("span");
      msg.textContent = "O(hints) is for practice only; don't use it during live contests.";
      const dismiss = document.createElement("button");
      dismiss.type = "button";
      dismiss.className = "hb-btn";
      dismiss.textContent = "Dismiss";
      dismiss.addEventListener("click", () => {
        this.contestDismissed = true;
        this.render();
      });
      banner.append(msg, dismiss);
      card.appendChild(banner);
    }

    // Body (accessible live region)
    const body = document.createElement("div");
    body.className = "hb-body";
    body.setAttribute("role", "status");
    body.setAttribute("aria-live", "polite");

    this.hints.forEach((entry, idx) => {
      const isOld = idx < this.hints.length - 1;
      const item = document.createElement("div");
      item.className = isOld ? "hb-hint-item old" : "hb-hint-item";

      const meta = document.createElement("div");
      meta.className = "hb-hint-meta";
      meta.textContent =
        entry.level >= MAX_LEVEL - 1
          ? `Hint ${entry.level} · Strong hint`
          : `Hint ${entry.level}`;

      if (entry.flagged) {
        const soft = document.createElement("span");
        soft.className = "hb-soft-badge";
        soft.textContent = "this hint was softened";
        meta.appendChild(soft);
      }

      const content = document.createElement("div");
      renderMathText(entry.text, content);

      item.append(meta, content);
      body.appendChild(item);
    });

    if (this.loading) {
      const shimmerWrap = document.createElement("div");
      shimmerWrap.className = "hb-shimmer-wrap";
      const s1 = document.createElement("div");
      s1.className = "hb-shimmer";
      const s2 = document.createElement("div");
      s2.className = "hb-shimmer short";
      shimmerWrap.append(s1, s2);
      body.appendChild(shimmerWrap);
    }

    if (this.errorMessage) {
      const errBox = document.createElement("div");
      errBox.className = "hb-error";
      const errText = document.createElement("span");
      errText.textContent = this.errorMessage;
      const retryBtn = document.createElement("button");
      retryBtn.type = "button";
      retryBtn.className = "hb-btn";
      retryBtn.textContent = "Retry";
      retryBtn.addEventListener("click", () => {
        void this.requestNextHint();
      });
      errBox.append(errText, retryBtn);
      body.appendChild(errBox);
    }

    if (this.confirmStrongHint) {
      const confirmBox = document.createElement("div");
      confirmBox.className = "hb-confirm";
      const confirmText = document.createElement("span");
      confirmText.textContent = `These last hints get close to the solution. Show hint ${MAX_LEVEL - 1}?`;

      const confirmActions = document.createElement("div");
      confirmActions.className = "hb-confirm-actions";

      const cancelBtn = document.createElement("button");
      cancelBtn.type = "button";
      cancelBtn.className = "hb-btn";
      cancelBtn.textContent = "Not yet";
      cancelBtn.addEventListener("click", () => {
        this.confirmStrongHint = false;
        this.render();
      });

      const showBtn = document.createElement("button");
      showBtn.type = "button";
      showBtn.className = "hb-btn strong";
      showBtn.textContent = "Show";
      showBtn.addEventListener("click", () => {
        this.confirmStrongHint = false;
        void this.requestNextHint();
      });

      confirmActions.append(cancelBtn, showBtn);
      confirmBox.append(confirmText, confirmActions);
      body.appendChild(confirmBox);
    }

    card.appendChild(body);

    if (this.hints.length > 0 && typeof body.scrollTo === "function") {
      const prefersReduced =
        typeof window.matchMedia === "function" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      body.scrollTo({
        top: body.scrollHeight,
        behavior: prefersReduced ? "auto" : "smooth",
      });
    } else if (this.hints.length > 0) {
      body.scrollTop = body.scrollHeight;
    }

    // Footer
    const footer = document.createElement("div");
    footer.className = "hb-footer";

    const shortcut = document.createElement("span");
    shortcut.className = "hb-shortcut-hint";
    shortcut.textContent = "Alt+H toggle · Alt+N next · Esc close";

    const nextBtn = document.createElement("button");
    nextBtn.type = "button";
    if (this.hints.length >= MAX_LEVEL) {
      nextBtn.className = "hb-btn";
      nextBtn.disabled = true;
      nextBtn.textContent = "No more hints, you've got this.";
    } else {
      nextBtn.className = this.hints.length >= MAX_LEVEL - 2 ? "hb-btn strong" : "hb-btn primary";
      nextBtn.disabled = this.loading;
      nextBtn.textContent = this.hints.length === 0 ? "Get hint" : "Next hint";
      nextBtn.addEventListener("click", () => {
        void this.handleNextClick();
      });
    }

    footer.append(shortcut, nextBtn);
    card.appendChild(footer);

    this.root.appendChild(card);
  }

  private render(): void {
    this.root.replaceChildren();
    if (!this.expanded) {
      this.renderPill();
    } else {
      this.renderCard();
    }
  }
}

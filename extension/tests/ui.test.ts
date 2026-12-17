import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { HintBarUI } from "../src/content/ui/HintBar";
import { renderMathText } from "../src/content/ui/mathTokenizer";
import { isContestUrl } from "../src/content/ui/theme";
import { MAX_LEVEL } from "../src/shared/types";

function setupDomAndChrome(sendMessageImpl: ReturnType<typeof vi.fn>) {
  const dom = new JSDOM(
    `<!doctype html><html><body><main>
      <h1>Two Sum</h1>
      <div data-track-load="description_content">${"Given an array of integers nums and an integer target, return indices of the two numbers. ".repeat(3)}</div>
    </main></body></html>`,
    { url: "https://leetcode.com/problems/two-sum/" }
  );

  let capturedShadow: ShadowRoot | null = null;
  const origAttach = dom.window.HTMLElement.prototype.attachShadow;
  dom.window.HTMLElement.prototype.attachShadow = function (init: ShadowRootInit) {
    const sr = origAttach.call(this, init);
    capturedShadow = sr;
    return sr;
  };

  Object.assign(globalThis, {
    window: dom.window,
    document: dom.window.document,
    HTMLElement: dom.window.HTMLElement,
    HTMLDivElement: dom.window.HTMLDivElement,
    KeyboardEvent: dom.window.KeyboardEvent,
    PointerEvent: dom.window.MouseEvent,
    chrome: {
      storage: {
        local: {
          get: vi.fn().mockResolvedValue({}),
          set: vi.fn().mockResolvedValue(undefined),
        },
      },
      runtime: {
        sendMessage: sendMessageImpl,
      },
    },
  });

  return {
    dom,
    getShadow: () => {
      if (!capturedShadow) throw new Error("ShadowRoot not captured");
      return capturedShadow;
    },
  };
}

async function flushMicrotasks(): Promise<void> {
  for (let i = 0; i < 6; i++) {
    await Promise.resolve();
  }
}

describe("O(hints) UI helpers & HintBarUI", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("tokenizes backtick code spans, math tokens, unmatched backticks, and hostile HTML safely", () => {
    const dom = new JSDOM("<div></div>");
    globalThis.document = dom.window.document;
    const container = dom.window.document.querySelector("div")!;

    const input =
      "Use `L[i] = <img src=x onerror=alert(1)>` and `unmatched with O(n²) and 10⁵ and ≤ and <img src=x onerror=alert(1)>.";
    renderMathText(input, container);

    const codeSpans = container.querySelectorAll(".hb-code");
    expect(codeSpans.length).toBe(1);
    expect(codeSpans[0].textContent).toBe("L[i] = <img src=x onerror=alert(1)>");

    const mathSpans = container.querySelectorAll(".hb-math");
    expect(Array.from(mathSpans).map((s) => s.textContent)).toEqual([
      "O(n²)",
      "10⁵",
      "≤",
    ]);

    // Hostile HTML inside and outside backticks must never become elements
    expect(container.querySelector("img")).toBeNull();
    expect(container.textContent).toContain("`unmatched");
    expect(container.textContent).toContain("<img src=x onerror=alert(1)>");
  });

  it("detects live contest URLs on Codeforces and other platforms", () => {
    expect(isContestUrl("https://codeforces.com/contest/1900/problem/A")).toBe(true);
    expect(isContestUrl("https://codeforces.com/gym/104000/problem/B")).toBe(true);
    expect(isContestUrl("https://codeforces.com/problemset/problem/1/A")).toBe(false);
    expect(isContestUrl("https://leetcode.com/contest/weekly-contest-400/problems/x/")).toBe(true);
    expect(isContestUrl("https://leetcode.com/problems/two-sum/")).toBe(false);
  });

  it("renders 7 dots, 'Hint 3 of 7', confirms only before level 6, and disables after level 7", async () => {
    vi.useFakeTimers();
    let now = 10_000;
    vi.setSystemTime(now);

    const sendMessage = vi.fn().mockImplementation(async (msg: { type: string; payload: { level: number } }) => ({
      ok: true,
      hint: `Hint text for level ${msg.payload.level}`,
      level: msg.payload.level,
      maxLevel: MAX_LEVEL,
      cached: false,
      flagged: false,
    }));

    const { getShadow } = setupDomAndChrome(sendMessage);
    const bar = new HintBarUI();

    // Open -> automatically requests Hint 1
    bar.toggle();
    await flushMicrotasks();

    const shadow = getShadow();
    expect(shadow.querySelectorAll(".hb-dot").length).toBe(7);

    // Advance to Hint 3
    for (const expectedLevel of [2, 3]) {
      now += 500;
      vi.setSystemTime(now);
      const nextBtn = shadow.querySelector(".hb-footer .hb-btn") as HTMLButtonElement;
      expect(nextBtn.textContent).toBe("Next hint");
      nextBtn.click();
      await flushMicrotasks();
      expect(sendMessage).toHaveBeenLastCalledWith(
        expect.objectContaining({
          type: "GET_HINT",
          payload: expect.objectContaining({ level: expectedLevel }),
        })
      );
    }

    expect(shadow.querySelector(".hb-level-label")?.textContent).toBe("Hint 3 of 7");
    expect(shadow.querySelector(".hb-dots")?.getAttribute("aria-label")).toBe("Hint 3 of 7");
    expect(shadow.querySelector(".hb-confirm")).toBeNull();

    // Advance to 4 and 5 (no confirm)
    for (const expectedLevel of [4, 5]) {
      now += 500;
      vi.setSystemTime(now);
      (shadow.querySelector(".hb-footer .hb-btn") as HTMLButtonElement).click();
      await flushMicrotasks();
      expect(sendMessage).toHaveBeenLastCalledWith(
        expect.objectContaining({
          payload: expect.objectContaining({ level: expectedLevel }),
        })
      );
      expect(shadow.querySelector(".hb-confirm")).toBeNull();
    }

    // Clicking Next before level 6 shows confirm prompt
    now += 500;
    vi.setSystemTime(now);
    (shadow.querySelector(".hb-footer .hb-btn") as HTMLButtonElement).click();
    const confirmBox = shadow.querySelector(".hb-confirm");
    expect(confirmBox).not.toBeNull();
    expect(confirmBox?.textContent).toContain("These last hints get close to the solution. Show hint 6?");
    expect(sendMessage).toHaveBeenCalledTimes(5);

    // Escape cancels confirm without collapsing card
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(shadow.querySelector(".hb-confirm")).toBeNull();
    expect(shadow.querySelector(".hb-card")).not.toBeNull();

    // Trigger confirm again and click Show -> requests level 6
    now += 500;
    vi.setSystemTime(now);
    (shadow.querySelector(".hb-footer .hb-btn") as HTMLButtonElement).click();
    const showBtn = shadow.querySelector(".hb-confirm .hb-btn.strong") as HTMLButtonElement;
    expect(showBtn.textContent).toBe("Show");
    showBtn.click();
    await flushMicrotasks();
    expect(sendMessage).toHaveBeenCalledTimes(6);
    expect(shadow.querySelector(".hb-level-label")?.textContent).toBe("Hint 6 of 7");
    expect(shadow.querySelector(".hb-strong-badge")?.textContent).toBe("Strong hint");

    // Level 7 needs NO second confirm
    now += 500;
    vi.setSystemTime(now);
    (shadow.querySelector(".hb-footer .hb-btn") as HTMLButtonElement).click();
    await flushMicrotasks();
    expect(sendMessage).toHaveBeenCalledTimes(7);
    expect(shadow.querySelector(".hb-level-label")?.textContent).toBe("Hint 7 of 7");

    const finalBtn = shadow.querySelector(".hb-footer .hb-btn") as HTMLButtonElement;
    expect(finalBtn.disabled).toBe(true);
    expect(finalBtn.textContent).toBe("No more hints, you've got this.");
  });

  it("Retry re-requests the exact same level after an error", async () => {
    vi.useFakeTimers();
    let now = 20_000;
    vi.setSystemTime(now);

    const sendMessage = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        hint: "Hint 1",
        level: 1,
        maxLevel: MAX_LEVEL,
        cached: false,
        flagged: false,
      })
      .mockResolvedValueOnce({
        ok: false,
        error: "LLM provider error",
        code: 502,
        errorCode: "LLM_UNAVAILABLE",
      })
      .mockResolvedValueOnce({
        ok: true,
        hint: "Hint 2 recovered",
        level: 2,
        maxLevel: MAX_LEVEL,
        cached: false,
        flagged: false,
      });

    const { getShadow } = setupDomAndChrome(sendMessage);
    const bar = new HintBarUI();
    bar.toggle();
    await flushMicrotasks();

    now += 500;
    vi.setSystemTime(now);
    const shadow = getShadow();
    (shadow.querySelector(".hb-footer .hb-btn") as HTMLButtonElement).click();
    await flushMicrotasks();

    const errBox = shadow.querySelector(".hb-error");
    expect(errBox?.textContent).toContain(
      "The hint service is temporarily unavailable. Try again in a minute."
    );

    now += 500;
    vi.setSystemTime(now);
    (errBox?.querySelector(".hb-btn") as HTMLButtonElement).click();
    await flushMicrotasks();

    expect(sendMessage).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ payload: expect.objectContaining({ level: 2 }) })
    );
    expect(sendMessage).toHaveBeenNthCalledWith(
      3,
      expect.objectContaining({ payload: expect.objectContaining({ level: 2 }) })
    );
    expect(shadow.querySelector(".hb-level-label")?.textContent).toBe("Hint 2 of 7");
  });
});

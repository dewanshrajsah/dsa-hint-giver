import { JSDOM } from "jsdom";
import { describe, expect, it } from "vitest";
import { extractProblem } from "../src/content/extract";

function runOnHtml(
  html: string,
  url: string,
  options: { includeUserCode?: boolean; selection?: string } = {}
) {
  const dom = new JSDOM(html, { url });
  const win = dom.window as unknown as Window;
  if (options.selection !== undefined) {
    Object.defineProperty(win, "getSelection", {
      value: () => ({ toString: () => options.selection }),
    });
  }
  return extractProblem({
    doc: dom.window.document,
    win,
    url,
    includeUserCode: options.includeUserCode ?? false,
  });
}

describe("extractProblem", () => {
  it("extracts LeetCode problem using data-attribute selectors", () => {
    const html = `
      <html><body>
        <a data-cy="question-title" href="/problems/two-sum/">1. Two Sum</a>
        <div data-track-load="description_content">
          <p>Given an array of integers <code>nums</code> and an integer <code>target</code>, return indices of the two numbers such that they add up to <code>target</code>.</p>
          <pre>Input: nums = [2,7,11,15], target = 9\nOutput: [0,1]</pre>
          <ul><li>2 &le; nums.length &le; 10<sup>4</sup></li></ul>
        </div>
        <div class="monaco-editor"><div class="view-lines"><div class="view-line">class Solution:</div><div class="view-line">    pass</div></div></div>
      </body></html>
    `;
    const res = runOnHtml(html, "https://leetcode.com/problems/two-sum/", {
      includeUserCode: true,
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.source).toBe("adapter");
    expect(res.problem.platform).toBe("leetcode");
    expect(res.problem.title).toContain("Two Sum");
    expect(res.problem.statement).toContain("10^4");
    expect(res.problem.constraints).toContain("10^4");
    expect(res.problem.examples).toContain("target = 9");
    expect(res.userCode).toContain("class Solution:");
  });

  it("extracts Codeforces problem using .problem-statement", () => {
    const html = `
      <html><body>
        <div class="problem-statement">
          <div class="header">
            <div class="title">A. Theatre Square</div>
            <div class="time-limit">time limit per test1 second</div>
            <div class="memory-limit">memory limit per test256 megabytes</div>
          </div>
          <div><p>Theatre Square in the capital city of Berland has a rectangular shape with the size n &times; m meters. On the occasion of the city's anniversary, a decision was taken to pave the Square with square granite flagstones.</p></div>
          <div class="sample-tests"><pre>6 6 4\n4</pre></div>
        </div>
      </body></html>
    `;
    const res = runOnHtml(html, "https://codeforces.com/problemset/problem/1/A");
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.source).toBe("adapter");
    expect(res.problem.platform).toBe("codeforces");
    expect(res.problem.title).toBe("A. Theatre Square");
    expect(res.problem.statement).toContain("granite flagstones");
    expect(res.userCode).toBeNull();
  });

  it("extracts AtCoder problem using #task-statement", () => {
    const html = `
      <html><body>
        <div id="main-container"><span class="h2">A - N-choice question</span></div>
        <div id="task-statement">
          <span class="lang-en">
            <section><h3>Problem Statement</h3><p>Given integers A, B, and N integers C<sub>1</sub>, ..., C<sub>N</sub>, find i such that A + B = C<sub>i</sub>. Constraints: 1 &le; N &le; 300.</p></section>
            <section><pre>3 125 175\n200 300 400</pre></section>
          </span>
        </div>
      </body></html>
    `;
    const res = runOnHtml(html, "https://atcoder.jp/contests/abc300/tasks/abc300_a");
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.source).toBe("adapter");
    expect(res.problem.platform).toBe("atcoder");
    expect(res.problem.statement).toContain("C_1");
    expect(res.problem.statement).toContain("C_i");
  });

  it("extracts CSES problem using .content", () => {
    const html = `
      <html><body>
        <div class="title-block"><h1>Weird Algorithm</h1></div>
        <div class="content">
          <p>Consider an algorithm that takes as input a positive integer n. If n is even, the algorithm divides it by two, and if n is odd, the algorithm multiplies it by three and adds one. Constraints: 1 &le; n &le; 10<sup>6</sup>.</p>
          <pre>Input:\n3\nOutput:\n3 10 5 16 8 4 2 1</pre>
        </div>
      </body></html>
    `;
    const res = runOnHtml(html, "https://cses.fi/problemset/task/1068");
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.source).toBe("adapter");
    expect(res.problem.platform).toBe("cses");
    expect(res.problem.title).toBe("Weird Algorithm");
    expect(res.problem.statement).toContain("10^6");
  });

  it("uses generic fallback on unknown coding problem site", () => {
    const html = `
      <html><head><title>Custom Judge - Sum of Pairs</title></head><body>
        <nav>Home | Contests | Leaderboard</nav>
        <main>
          <div id="problem-box">
            <h1>Sum of Pairs</h1>
            <p>Given an array of n integers a<sub>1</sub>, ..., a<sub>n</sub>, count how many pairs sum to a target K.</p>
            <p><strong>Input</strong>: The first line contains n and K.</p>
            <p><strong>Output</strong>: Print a single integer, the number of valid pairs.</p>
            <p><strong>Constraints</strong>: 1 &le; n &le; 10<sup>5</sup>, 1 &le; K &le; 10<sup>9</sup>.</p>
            <pre>Sample Input\n4 5\n1 2 3 4</pre>
          </div>
        </main>
        <aside class="sidebar">Recent submissions</aside>
      </body></html>
    `;
    const res = runOnHtml(html, "https://customjudge.example.com/problem/42");
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.source).toBe("fallback");
    expect(res.problem.statement).toContain("a_1");
    expect(res.problem.statement).toContain("10^5");
    expect(res.problem.statement).not.toContain("Recent submissions");
  });

  it("rejects a random article page with NO_PROBLEM_FOUND", () => {
    const html = `
      <html><head><title>How to Bake Sourdough Bread</title></head><body>
        <header><nav>Recipes | About | Contact</nav></header>
        <main>
          <article>
            <h1>How to Bake Sourdough Bread at Home</h1>
            <p>Baking sourdough bread is a rewarding weekend ritual that requires only flour, water, salt, and a lively starter culture.</p>
            <p>Start by mixing your ingredients in a large bowl and letting the dough autolyse for forty-five minutes before folding.</p>
            <p>Bake in a preheated Dutch oven until the crust turns deep golden brown and sounds hollow when tapped.</p>
          </article>
        </main>
        <footer>Copyright 2026</footer>
      </body></html>
    `;
    const res = runOnHtml(html, "https://blog.example.com/sourdough");
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.errorCode).toBe("NO_PROBLEM_FOUND");
  });

  it("uses user text selection (>= 40 chars) as manual override", () => {
    const html = `<html><body><h1>Any Page</h1><p>Short text.</p></body></html>`;
    const selection =
      "Given n intervals [l_i, r_i] with 1 <= n <= 10^5, merge all overlapping intervals.";
    const res = runOnHtml(html, "https://blog.example.com/notes", { selection });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.source).toBe("selection");
    expect(res.problem.statement).toBe(selection);
  });

  it("returns NO_PROBLEM_FOUND when extracted statement is under 80 chars", () => {
    const html = `
      <html><body>
        <div class="problem-statement">
          <div class="header"><div class="title">Tiny</div></div>
          <p>Too short.</p>
        </div>
      </body></html>
    `;
    const res = runOnHtml(html, "https://codeforces.com/problemset/problem/1/Z");
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.errorCode).toBe("NO_PROBLEM_FOUND");
  });
});

# O(hints)

A **practice-only** Chrome extension (Manifest V3) and FastAPI backend that floats a slim, progressive hint bar at the top of coding problem pages. Each click reveals the next 1–2 sentence hint without spoiling the full solution or writing code.

> **Practice Use Only & Terms of Service Notice**
> O(hints) is strictly for solo practice and learning. **Do not use O(hints) during live coding contests, rated rounds, or interviews.** Reading the DOM on pages you visit is fine for personal use, but you should review each platform's Terms of Service before publishing to the Chrome Web Store.

## Demo

![O(hints) Demo GIF Placeholder](docs/demo-placeholder.gif)
*(Record and drop a short screen capture at `docs/demo-placeholder.gif` showing the collapsed pill, Level 1–4 escalation, and Level 4 confirmation.)*

## Architecture

```mermaid
flowchart LR
    Page["Coding Platform DOM"] -->|"Lazy Extract / Selection"| CS["O(hints) Content Script (Closed Shadow DOM)"]
    CS -->|"chrome.runtime.sendMessage (GET_HINT)"| BG["Background Service Worker"]
    BG -->|"POST /v1/hint (10s timeout + 1 retry)"| API["O(hints) FastAPI Backend"]
    API -->|"Check sha256(title + statement) + level + prompt_version"| Cache[("SQLite Cache")]
    API -->|"Hint Prompt (Temp 0.4, Max 200 tok)"| HintLLM["Hint LLM Provider"]
    HintLLM -->|"Deterministic Checks + Judge JSON"| JudgeLLM["Cheaper Judge LLM"]
    JudgeLLM -->|"Rewrite / Fallback if Leaking"| API
    API -->|"Hint + flagged badge"| BG --> CS
```

## How the Hint Ladder & Leak Checker Work

### 7-Level Progressive Hint Ladder & Inline Formula Style
Each problem escalates through 7 LeetCode-style levels (sending up to 6 `previousHints` in the session chain):

| Level | Name | Focus |
| ---: | --- | --- |
| 1 | **Orientation** | Restates the optimization/counting goal with problem quantities and target complexity from constraints (no technique name). |
| 2 | **Simplify** | Points to an easier special case or reframing that exposes structure (no technique name). |
| 3 | **Key observation** | States the invariant, monotonicity, or math identity that makes the problem tractable. |
| 4 | **Define the state** | Names the quantity, array, or structure to maintain and what it stores. |
| 5 | **Combine** | Explains how the defined pieces combine via a short formula or case split (no code). |
| 6 | **Refinement (strong hint)** | Highlights the subtle case or boundary condition and what to optimize/sum over (requires confirmation). |
| 7 | **Full approach (strong hint)** | Summarizes the complete approach and final time complexity in 1–2 sentences (no code). |

**Inline formula style**: Hints use plain Unicode math (`≤`, `≥`, `≠`, `²`, `√`, `Σ`, `10⁵`, `O(n log n)`) and short single-backtick spans (`≤ 40` chars, e.g. `` `L[i]` ``, `` `2d = nums[i+1] − nums[i−1]` ``) rendered as wrappable monospace pills—never LaTeX or fenced code blocks.

### Two-Stage Leak Checker
1. **Deterministic post-checks** ([leakcheck.py](backend/app/leakcheck.py)): Rejects fenced code (` ``` ` / `~~~`), oversized or code-like backtick spans, LaTeX markers, leading labels (`Hint 3:`), near-duplicate repeats (Jaccard `≥ 0.8`), `> 2` sentences, and `> 60` words (regenerating once with a `shorter` nudge if violated).
2. **Cheaper LLM Judge** (`MODEL_JUDGE`): Evaluates `{"leaks_solution": bool, "too_vague": bool, "reason": str}` with level-scaled strictness and fail-closed JSON parsing. Enforces a maximum of 5 LLM calls per hint request.

## Evaluation Results (`/eval`)

Evaluated across 30 problems (210 hints per mode across 14 topics) in [eval/problems.json](eval/problems.json) using [eval/run_eval.py](eval/run_eval.py). *Run live eval to fill real model numbers:*

| Metric | Leak Check OFF | Leak Check ON |
| --- | ---: | ---: |
| Total hints | 210 | 210 |
| Leak rate (%) | *run live eval to fill* | *run live eval to fill* |
| Avg word count | *run live eval to fill* | *run live eval to fill* |
| Within 2 sentences (%) | *run live eval to fill* | *run live eval to fill* |
| References problem specifics (%) | *run live eval to fill* | *run live eval to fill* |
| Contains formula or code span (%) | *run live eval to fill* | *run live eval to fill* |
| Repeats previous hint (%) | *run live eval to fill* | *run live eval to fill* |
| Judge specificity (1-5) | *run live eval to fill* | *run live eval to fill* |
| Flagged hints | *run live eval to fill* | *run live eval to fill* |

## Setup (Development)

### 1. Backend (`backend/`)
```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\python -m pip install -r requirements.txt
copy .env.example .env
# Edit .env and set LLM_PROVIDER (gemini | anthropic | openai) and your API key
.\.venv\Scripts\uvicorn app.main:app --reload --port 8000
```

Run backend tests:
```powershell
cd backend
.\.venv\Scripts\pytest -v
```

### 2. Extension (`extension/`)
```powershell
cd extension
npm install
npm test
npm run build
```
Load `extension/dist` in `chrome://extensions` with **Developer mode** enabled (**Load unpacked**).

## Production Deploy (Render or Railway)

### Render (Docker)
1. Create a new **Web Service** connected to this repository, with **Root Directory** set to `backend` and **Runtime** set to **Docker** (uses [backend/Dockerfile](backend/Dockerfile)).
2. Add a **Persistent Disk** mounted at `/app/data` (so SQLite survives deploys).
3. Set Environment Variables:
   - `LLM_PROVIDER` = `gemini` (or `anthropic` / `openai`)
   - `GEMINI_API_KEY` (or `ANTHROPIC_API_KEY` / `OPENAI_API_KEY`)
   - `MODEL_HINT` / `MODEL_JUDGE` (optional overrides)
   - `SQLITE_DB_PATH` = `/app/data/hints.db`
   - `CORS_ORIGINS` = *(optional extra origins; `chrome-extension://*` is allowed automatically)*
4. Deploy and note your HTTPS URL (e.g. `https://o-hints-api.onrender.com`).

### Railway (Docker)
1. Create a new Project → **Deploy from Repo**, set Root Directory to `backend`.
2. Attach a **Volume** mounted at `/app/data`.
3. Add the same environment variables (`LLM_PROVIDER`, API key, `SQLITE_DB_PATH=/app/data/hints.db`).
4. Generate a public HTTPS domain in Service Settings.

### Pointing the Extension at Production
1. Open Chrome → `chrome://extensions` → O(hints) → **Extension options**.
2. Set **Backend Server** to your deployed HTTPS URL (e.g. `https://o-hints-api.onrender.com`), click **Save**, then click **Test /health**.

## Supported Platforms & Adding an Adapter

Built-in adapters in [adapters.config.ts](extension/src/content/extract/adapters.config.ts):
- LeetCode, Codeforces, CodeChef, HackerRank, AtCoder, GeeksforGeeks, CSES, HackerEarth, Coding Ninjas (plus host permissions for SPOJ, Kattis, CS Academy, and Codeforces mirror).
- Any other site can be enabled on-demand by clicking the O(hints) toolbar icon and granting host permission.

To add a new platform adapter, append an entry to `SITE_ADAPTERS` in [adapters.config.ts](extension/src/content/extract/adapters.config.ts) with `id`, `hostMatch`, `titleSelectors`, `statementSelectors`, `constraintsSelectors`, `examplesSelectors`, and `codeEditorSelectors`, and add its host pattern to [manifest.json](extension/public/manifest.json).

## Limitations
- Site adapters are based on standard DOM selectors and were not verified in a live Chrome session against every platform's latest markup; if a site updates its layout, O(hints) falls back to generic extraction or manual text selection (`≥ 40` chars).
- Live contest detection relies on URL patterns (`/contest/`, `/gym/`).
- Rate limits default to 60 hints/hour and 400/day per `clientId + IP` in memory (`slowapi`).

## Final End-to-End Test Checklist

- [ ] **LeetCode**: Open a problem, click `O(hints)` → Hint 1 of 7 renders; drag pill horizontally and reload to verify position persists.
- [ ] **Codeforces**: Open a `/contest/...` problem → verify dismissible practice-only notice appears; test `/problemset/...` extraction.
- [ ] **CodeChef**: Open a problem and verify statement + constraints extraction.
- [ ] **HackerRank**: Open a challenge and verify statement extraction.
- [ ] **Unsupported site**: Visit any other coding/blog page, click the toolbar icon → grant permission → verify pill injects, non-problem page shows `NO_PROBLEM_FOUND`, and selecting `≥ 40` chars works as manual override.
- [ ] **SPA navigation**: Navigate between two LeetCode problems without full page reload → verify hint history resets and bar collapses.
- [ ] **Backend down**: Stop uvicorn → click `O(hints)` → verify graceful offline error + **Retry** button (no page freeze).
- [ ] **Rate limit hit**: Exceed `RATE_LIMIT_HOURLY` → verify HTTP 429 friendly message appears.
- [ ] **Hint escalation 1→7**: Click through Hints 1–5, confirm Hint 6 prompt (`"These last hints get close to the solution. Show hint 6?"`), advance to Hint 7 (no second confirm), and verify button disables at `"No more hints, you've got this."`.

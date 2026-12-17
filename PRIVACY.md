# O(hints) Privacy Policy

O(hints) is built for solo coding practice and minimizes data collection.

## What Data Is Sent to the Backend
When you click **Hint** or **Next hint**, the extension sends a `POST /v1/hint` request containing:
- **Problem context**: `platform`, `url`, `title`, `statement` (or your selected text), and optional `constraints` and `examples` extracted from the active page.
- **Session hint chain**: `previousHints` (up to 6 earlier hints) already shown for the current problem (held only in page memory and cleared on navigation or manual selection change).
- **Optional user code**: `userCode` from the page's code editor **only** if you explicitly enable **"Send my current code to improve hints"** in the extension Options page (disabled by default).
- **Anonymous client ID**: A random UUID (`clientId`) generated locally on install and stored in `chrome.storage.local` solely for per-client rate limiting.

## What Is Stored & Logged
- **SQLite cache**: Generic hints (when `userCode` is `null`) are cached in SQLite keyed by `sha256(normalized title + statement)` and `level` so repeated requests don't re-call the LLM.
- **No problem/code logging**: The backend never logs `problem.statement` or `userCode`. When the leak checker flags a hint, only `platform`, `title`, `level`, and the judge's short `reason` are logged.
- **Third-party LLM provider**: Prompts containing the fields above are sent to your configured `LLM_PROVIDER` (`gemini`, `anthropic`, or `openai`) using your backend `.env` API key.
- **No telemetry or analytics**: O(hints) includes no third-party analytics, ads, or tracking pixels.

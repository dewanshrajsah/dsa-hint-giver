import {
  DEFAULT_BACKEND_URL,
  getStoredSettings,
  setEnabledOrigins,
} from "../shared/storage";
import { MAX_LEVEL } from "../shared/types";
import type {
  CheckHealthResponse,
  DisableSiteResponse,
  ExtensionMessage,
  GetHintResponse,
  HealthApiResponse,
  HintApiRequest,
  HintApiResponse,
  HintRequestPayload,
} from "../shared/types";

const BUILTIN_HOST_SUFFIXES = [
  "leetcode.com",
  "codeforces.com",
  "codechef.com",
  "hackerrank.com",
  "atcoder.jp",
  "geeksforgeeks.org",
  "cses.fi",
  "hackerearth.com",
  "codingninjas.com",
  "spoj.com",
  "kattis.com",
  "csacademy.com",
  "codeforces.ml",
];

function isBuiltinHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  return BUILTIN_HOST_SUFFIXES.some(
    (suffix) => lower === suffix || lower.endsWith(`.${suffix}`)
  );
}

function scriptIdForOrigin(origin: string): string {
  // Deterministic safe ID for chrome.scripting.registerContentScripts
  const safe = origin.replace(/[^a-zA-Z0-9_-]/g, "_");
  return `hintbar_site_${safe}`;
}

async function syncRegisteredContentScripts(): Promise<void> {
  const { enabledOrigins } = await getStoredSettings();
  const existing = await chrome.scripting.getRegisteredContentScripts();
  const existingIds = new Set(existing.map((s) => s.id));

  const toRegister: chrome.scripting.RegisteredContentScript[] = [];
  for (const origin of enabledOrigins) {
    const id = scriptIdForOrigin(origin);
    if (!existingIds.has(id)) {
      toRegister.push({
        id,
        matches: [`${origin}/*`],
        js: ["content.js"],
        runAt: "document_idle",
        persistAcrossSessions: true,
      });
    }
  }

  if (toRegister.length > 0) {
    await chrome.scripting.registerContentScripts(toRegister);
  }
}

const REQUEST_TIMEOUT_MS = 10_000;

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs = REQUEST_TIMEOUT_MS
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function handleGetHint(payload: HintRequestPayload): Promise<GetHintResponse> {
  const settings = await getStoredSettings();
  const apiBody: HintApiRequest = {
    problem: payload.problem,
    level: payload.level,
    previousHints: payload.previousHints,
    userCode: settings.sendUserCode ? payload.userCode : null,
    clientId: settings.clientId,
  };
  const url = `${settings.backendUrl}/v1/hint`;
  const init: RequestInit = {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(apiBody),
  };

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetchWithTimeout(url, init, REQUEST_TIMEOUT_MS);

      if (!res.ok) {
        let detail = `Backend returned HTTP ${res.status}`;
        let errorCode: string | undefined;
        try {
          const errJson = (await res.json()) as { detail?: string; code?: string };
          if (typeof errJson.detail === "string" && errJson.detail.length > 0) {
            detail = errJson.detail;
          }
          if (typeof errJson.code === "string" && errJson.code.length > 0) {
            errorCode = errJson.code;
          }
        } catch {
          // Ignore non-JSON error body
        }
        return { ok: false, error: detail, code: res.status, errorCode };
      }

      const data = (await res.json()) as HintApiResponse;
      return {
        ok: true,
        hint: data.hint,
        level: data.level,
        maxLevel: data.maxLevel ?? MAX_LEVEL,
        cached: data.cached,
        flagged: data.flagged,
      };
    } catch (err) {
      if (attempt === 0) {
        continue; // One automatic retry on network error / timeout
      }
      const isAbort = err instanceof Error && err.name === "AbortError";
      const message = isAbort
        ? "Hint request timed out after 10s."
        : err instanceof Error
          ? err.message
          : "Failed to reach O(hints) backend.";
      return { ok: false, error: message, code: 0 };
    }
  }

  return { ok: false, error: "Failed to reach O(hints) backend.", code: 0 };
}

async function handleCheckHealth(): Promise<CheckHealthResponse> {
  try {
    const { backendUrl } = await getStoredSettings();
    const res = await fetchWithTimeout(`${backendUrl}/health`, { method: "GET" }, 5_000);
    if (!res.ok) {
      return { ok: false, error: `HTTP ${res.status}` };
    }
    const data = (await res.json()) as HealthApiResponse;
    return { ok: true, status: data.status, provider: data.provider };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Connection failed";
    return { ok: false, error: message };
  }
}

async function handleDisableSite(origin: string): Promise<DisableSiteResponse> {
  try {
    const id = scriptIdForOrigin(origin);
    const registered = await chrome.scripting.getRegisteredContentScripts({
      ids: [id],
    });
    if (registered.length > 0) {
      await chrome.scripting.unregisterContentScripts({ ids: [id] });
    }

    const { enabledOrigins } = await getStoredSettings();
    await setEnabledOrigins(enabledOrigins.filter((item) => item !== origin));

    try {
      await chrome.permissions.remove({ origins: [`${origin}/*`] });
    } catch {
      // Ignore if permission was already revoked or not removable
    }
    return { ok: true };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to disable site";
    return { ok: false, error: message };
  }
}

chrome.runtime.onInstalled.addListener(() => {
  void (async () => {
    const current = await chrome.storage.local.get(["clientId", "backendUrl"]);
    const updates: Record<string, string> = {};
    if (typeof current.clientId !== "string" || current.clientId.length === 0) {
      updates.clientId = crypto.randomUUID();
    }
    if (typeof current.backendUrl !== "string" || current.backendUrl.length === 0) {
      updates.backendUrl = DEFAULT_BACKEND_URL;
    }
    if (Object.keys(updates).length > 0) {
      await chrome.storage.local.set(updates);
    }
    await syncRegisteredContentScripts();
  })();
});

chrome.runtime.onStartup.addListener(() => {
  void syncRegisteredContentScripts();
});

chrome.runtime.onMessage.addListener(
  (
    message: ExtensionMessage,
    _sender: chrome.runtime.MessageSender,
    sendResponse: (response: GetHintResponse | CheckHealthResponse | DisableSiteResponse) => void
  ) => {
    if (message.type === "GET_HINT") {
      void handleGetHint(message.payload).then(sendResponse);
      return true;
    }
    if (message.type === "CHECK_HEALTH") {
      void handleCheckHealth().then(sendResponse);
      return true;
    }
    if (message.type === "DISABLE_SITE") {
      void handleDisableSite(message.origin).then(sendResponse);
      return true;
    }
    if (message.type === "OPEN_OPTIONS") {
      void chrome.runtime.openOptionsPage();
      return false;
    }
    return false;
  }
);

chrome.action.onClicked.addListener((tab) => {
  void (async () => {
    if (!tab.id || !tab.url) return;
    let parsed: URL;
    try {
      parsed = new URL(tab.url);
    } catch {
      return;
    }
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return;
    }

    const origin = parsed.origin;
    const { enabledOrigins } = await getStoredSettings();
    const alreadyEnabled =
      isBuiltinHost(parsed.hostname) || enabledOrigins.includes(origin);

    if (alreadyEnabled) {
      try {
        await chrome.tabs.sendMessage(tab.id, { type: "TOGGLE_BAR" } satisfies ExtensionMessage);
      } catch {
        await chrome.scripting.executeScript({
          target: { tabId: tab.id },
          files: ["content.js"],
        });
      }
      return;
    }

    const granted = await chrome.permissions.request({
      origins: [`${origin}/*`],
    });
    if (!granted) return;

    await setEnabledOrigins([...enabledOrigins, origin]);
    const id = scriptIdForOrigin(origin);
    const existing = await chrome.scripting.getRegisteredContentScripts({ ids: [id] });
    if (existing.length === 0) {
      await chrome.scripting.registerContentScripts([
        {
          id,
          matches: [`${origin}/*`],
          js: ["content.js"],
          runAt: "document_idle",
          persistAcrossSessions: true,
        },
      ]);
    }
    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      files: ["content.js"],
    });
  })();
});

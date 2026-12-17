import type { StoredSettings } from "./types";

export const DEFAULT_BACKEND_URL = "http://localhost:8000";

const STORAGE_KEYS: Array<keyof StoredSettings> = [
  "clientId",
  "backendUrl",
  "sendUserCode",
  "enabledOrigins",
];

export function normalizeBackendUrl(url: string): string {
  return url.trim().replace(/\/+$/, "") || DEFAULT_BACKEND_URL;
}

export async function getStoredSettings(): Promise<StoredSettings> {
  const raw = await chrome.storage.local.get(STORAGE_KEYS);
  const clientId =
    typeof raw.clientId === "string" && raw.clientId.length > 0
      ? raw.clientId
      : crypto.randomUUID();

  if (typeof raw.clientId !== "string" || raw.clientId.length === 0) {
    await chrome.storage.local.set({ clientId });
  }

  const backendUrl =
    typeof raw.backendUrl === "string" && raw.backendUrl.trim().length > 0
      ? normalizeBackendUrl(raw.backendUrl)
      : DEFAULT_BACKEND_URL;

  const sendUserCode = typeof raw.sendUserCode === "boolean" ? raw.sendUserCode : false;
  const enabledOrigins = Array.isArray(raw.enabledOrigins)
    ? raw.enabledOrigins.filter((item): item is string => typeof item === "string")
    : [];

  return {
    clientId,
    backendUrl,
    sendUserCode,
    enabledOrigins,
  };
}

export async function setBackendUrl(url: string): Promise<string> {
  const normalized = normalizeBackendUrl(url);
  await chrome.storage.local.set({ backendUrl: normalized });
  return normalized;
}

export async function setSendUserCode(enabled: boolean): Promise<void> {
  await chrome.storage.local.set({ sendUserCode: enabled });
}

export async function setEnabledOrigins(origins: string[]): Promise<void> {
  const unique = Array.from(new Set(origins));
  await chrome.storage.local.set({ enabledOrigins: unique });
}

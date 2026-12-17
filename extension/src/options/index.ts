import {
  getStoredSettings,
  setBackendUrl,
  setSendUserCode,
} from "../shared/storage";
import type {
  CheckHealthResponse,
  DisableSiteResponse,
  ExtensionMessage,
} from "../shared/types";

const urlInput = document.getElementById("backend-url") as HTMLInputElement;
const saveUrlBtn = document.getElementById("save-url") as HTMLButtonElement;
const testHealthBtn = document.getElementById("test-health") as HTMLButtonElement;
const healthStatus = document.getElementById("health-status") as HTMLDivElement;
const sendCodeCheckbox = document.getElementById("send-user-code") as HTMLInputElement;
const sitesList = document.getElementById("enabled-sites") as HTMLUListElement;

function renderSites(origins: string[]): void {
  sitesList.replaceChildren();
  if (origins.length === 0) {
    const empty = document.createElement("li");
    empty.className = "muted";
    empty.textContent = "No custom sites enabled yet.";
    sitesList.appendChild(empty);
    return;
  }

  for (const origin of origins) {
    const li = document.createElement("li");
    li.className = "site-item";

    const label = document.createElement("span");
    label.textContent = origin;

    const removeBtn = document.createElement("button");
    removeBtn.type = "button";
    removeBtn.textContent = "Disable on this site";
    removeBtn.addEventListener("click", () => {
      void (async () => {
        const res = (await chrome.runtime.sendMessage({
          type: "DISABLE_SITE",
          origin,
        } satisfies ExtensionMessage)) as DisableSiteResponse;
        if (res.ok) {
          const updated = await getStoredSettings();
          renderSites(updated.enabledOrigins);
        }
      })();
    });

    li.append(label, removeBtn);
    sitesList.appendChild(li);
  }
}

async function checkHealth(): Promise<void> {
  healthStatus.textContent = "Checking /health...";
  const res = (await chrome.runtime.sendMessage({
    type: "CHECK_HEALTH",
  } satisfies ExtensionMessage)) as CheckHealthResponse;

  if (res.ok) {
    healthStatus.textContent = `Connected: status=${res.status}, provider=${res.provider}`;
  } else {
    healthStatus.textContent = `Failed to reach backend: ${res.error}`;
  }
}

async function init(): Promise<void> {
  const settings = await getStoredSettings();
  urlInput.value = settings.backendUrl;
  sendCodeCheckbox.checked = settings.sendUserCode;
  renderSites(settings.enabledOrigins);

  saveUrlBtn.addEventListener("click", () => {
    void (async () => {
      const saved = await setBackendUrl(urlInput.value);
      urlInput.value = saved;
      healthStatus.textContent = `Saved backend URL: ${saved}`;
    })();
  });

  testHealthBtn.addEventListener("click", () => {
    void checkHealth();
  });

  sendCodeCheckbox.addEventListener("change", () => {
    void setSendUserCode(sendCodeCheckbox.checked);
  });
}

void init();

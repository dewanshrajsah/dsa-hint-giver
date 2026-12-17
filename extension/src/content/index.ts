import type { ExtensionMessage } from "../shared/types";
import { watchProblemNavigation } from "./navigation";
import { HintBarUI } from "./ui/HintBar";

const HOST_ID = "hintbar-shadow-host";

function initHintBar(): void {
  if (document.getElementById(HOST_ID)) {
    return;
  }

  const bar = new HintBarUI();

  watchProblemNavigation(() => {
    bar.resetForNewProblem();
  });

  chrome.runtime.onMessage.addListener((message: ExtensionMessage) => {
    if (message.type === "TOGGLE_BAR") {
      bar.toggle();
    }
  });
}

initHintBar();

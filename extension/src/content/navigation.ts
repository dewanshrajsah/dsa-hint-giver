export function watchProblemNavigation(
  onProblemChange: (newKey: string) => void
): () => void {
  const currentKey = (): string => `${window.location.origin}${window.location.pathname}${window.location.search}|${document.title}`;

  let lastKey = currentKey();
  let debounceTimer: number | undefined;

  const checkForChange = (): void => {
    const next = currentKey();
    if (next !== lastKey) {
      lastKey = next;
      onProblemChange(next);
    }
  };

  const scheduleCheck = (): void => {
    if (debounceTimer !== undefined) {
      window.clearTimeout(debounceTimer);
    }
    debounceTimer = window.setTimeout(checkForChange, 250);
  };

  const origPushState = history.pushState.bind(history);
  const origReplaceState = history.replaceState.bind(history);

  history.pushState = function (...args: Parameters<History["pushState"]>): void {
    origPushState(...args);
    checkForChange();
  };

  history.replaceState = function (...args: Parameters<History["replaceState"]>): void {
    origReplaceState(...args);
    checkForChange();
  };

  window.addEventListener("popstate", checkForChange);

  const observer = new MutationObserver(scheduleCheck);
  const target = document.head ?? document.documentElement;
  if (target) {
    observer.observe(target, { childList: true, subtree: true, characterData: true });
  }

  return () => {
    history.pushState = origPushState;
    history.replaceState = origReplaceState;
    window.removeEventListener("popstate", checkForChange);
    observer.disconnect();
    if (debounceTimer !== undefined) {
      window.clearTimeout(debounceTimer);
    }
  };
}

export const HINTBAR_STYLES = `
:host {
  all: initial;
}

.hb-root {
  --hb-bg: #ffffff;
  --hb-surface: #f8fafc;
  --hb-text: #0f172a;
  --hb-muted: #475569;
  --hb-old-text: #475569;
  --hb-border: #cbd5e1;
  --hb-accent: #4338ca;
  --hb-accent-text: #ffffff;
  --hb-strong: #b45309;
  --hb-strong-bg: #fef3c7;
  --hb-math-bg: rgba(67, 56, 202, 0.08);
  --hb-shadow: 0 8px 24px rgba(15, 23, 42, 0.14);
  --hb-shimmer-a: #e2e8f0;
  --hb-shimmer-b: #f1f5f9;
  --hb-error-bg: #fef2f2;
  --hb-error-text: #991b1b;
  --hb-error-border: #fecaca;

  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
  color: var(--hb-text);
  pointer-events: auto;
  display: flex;
  flex-direction: column;
  align-items: center;
}

.hb-root[data-theme="dark"] {
  --hb-bg: #111827;
  --hb-surface: #1f2937;
  --hb-text: #f8fafc;
  --hb-muted: #cbd5e1;
  --hb-old-text: #cbd5e1;
  --hb-border: #374151;
  --hb-accent: #6366f1;
  --hb-accent-text: #ffffff;
  --hb-strong: #fbbf24;
  --hb-strong-bg: rgba(245, 158, 11, 0.16);
  --hb-math-bg: rgba(129, 140, 248, 0.18);
  --hb-shadow: 0 10px 28px rgba(0, 0, 0, 0.45);
  --hb-shimmer-a: #1f2937;
  --hb-shimmer-b: #374151;
  --hb-error-bg: rgba(153, 27, 27, 0.24);
  --hb-error-text: #fecaca;
  --hb-error-border: #7f1d1d;
}

.hb-pill {
  height: 36px;
  min-width: 112px;
  padding: 0 14px;
  border-radius: 999px;
  border: 1px solid var(--hb-border);
  background: var(--hb-bg);
  color: var(--hb-text);
  box-shadow: var(--hb-shadow);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  font-size: 14px;
  font-weight: 600;
  white-space: nowrap;
  cursor: grab;
  user-select: none;
  touch-action: none;
  transition: transform 0.15s ease, box-shadow 0.15s ease;
}

.hb-pill-label {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace;
  font-weight: 600;
  letter-spacing: -0.01em;
  white-space: nowrap;
}

.hb-pill:hover {
  transform: translateY(-1px);
}

.hb-pill:active {
  cursor: grabbing;
}

.hb-pill:focus-visible,
.hb-btn:focus-visible,
.hb-icon-btn:focus-visible {
  outline: 2px solid var(--hb-accent);
  outline-offset: 2px;
}

.hb-bulb {
  width: 16px;
  height: 16px;
  color: #eab308;
  flex-shrink: 0;
}

.hb-card {
  width: min(560px, calc(100vw - 24px));
  background: var(--hb-bg);
  color: var(--hb-text);
  border: 1px solid var(--hb-border);
  border-radius: 14px;
  box-shadow: var(--hb-shadow);
  overflow: hidden;
  transform-origin: top center;
  animation: hb-expand 0.18s ease-out;
}

@keyframes hb-expand {
  from {
    opacity: 0;
    transform: translateY(-6px) scale(0.98);
  }
  to {
    opacity: 1;
    transform: translateY(0) scale(1);
  }
}

.hb-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 14px;
  border-bottom: 1px solid var(--hb-border);
  background: var(--hb-surface);
  gap: 10px;
}

.hb-header-left {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  min-width: 0;
  font-size: 13px;
  font-weight: 600;
}

.hb-level-label {
  font-size: 12px;
  font-weight: 500;
  color: var(--hb-muted);
  white-space: nowrap;
}

.hb-dots {
  display: inline-flex;
  gap: 5px;
  margin-left: 4px;
}

.hb-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  border: 1.5px solid var(--hb-muted);
  background: transparent;
}

.hb-dot.filled {
  background: var(--hb-accent);
  border-color: var(--hb-accent);
}

.hb-dot.strong.filled {
  background: var(--hb-strong);
  border-color: var(--hb-strong);
}

.hb-strong-badge {
  font-size: 11px;
  font-weight: 700;
  padding: 2px 7px;
  border-radius: 999px;
  background: var(--hb-strong-bg);
  color: var(--hb-strong);
}

.hb-header-actions {
  display: flex;
  align-items: center;
  gap: 4px;
}

.hb-icon-btn {
  width: 28px;
  height: 28px;
  border-radius: 6px;
  border: none;
  background: transparent;
  color: var(--hb-muted);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  font-size: 16px;
  line-height: 1;
}

.hb-icon-btn:hover {
  background: var(--hb-math-bg);
  color: var(--hb-text);
}

.hb-contest-banner {
  padding: 8px 14px;
  background: var(--hb-strong-bg);
  color: var(--hb-strong);
  font-size: 12.5px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  border-bottom: 1px solid var(--hb-border);
}

.hb-body {
  padding: 14px;
  max-height: min(55vh, 420px);
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.hb-hint-item {
  font-size: 16px;
  line-height: 1.55;
  padding: 10px 12px;
  border-radius: 10px;
  background: var(--hb-surface);
  border: 1px solid var(--hb-border);
}

.hb-hint-item.old {
  color: var(--hb-old-text);
  font-size: 14px;
}

.hb-hint-meta {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 4px;
  font-size: 11px;
  font-weight: 600;
  color: var(--hb-muted);
  text-transform: uppercase;
  letter-spacing: 0.03em;
}

.hb-soft-badge {
  text-transform: none;
  letter-spacing: 0;
  padding: 1px 6px;
  border-radius: 999px;
  background: var(--hb-strong-bg);
  color: var(--hb-strong);
}

.hb-math,
.hb-code {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 0.92em;
  padding: 1px 5px;
  border-radius: 4px;
  background: var(--hb-math-bg);
}

.hb-code {
  white-space: normal;
  overflow-wrap: anywhere;
}

.hb-shimmer-wrap {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 6px 0;
}

.hb-shimmer {
  height: 14px;
  border-radius: 6px;
  background: linear-gradient(90deg, var(--hb-shimmer-a) 25%, var(--hb-shimmer-b) 50%, var(--hb-shimmer-a) 75%);
  background-size: 200% 100%;
  animation: hb-shimmer 1.2s infinite;
}

.hb-shimmer.short {
  width: 68%;
}

@keyframes hb-shimmer {
  0% { background-position: 200% 0; }
  100% { background-position: -200% 0; }
}

.hb-error {
  padding: 10px 12px;
  border-radius: 8px;
  background: var(--hb-error-bg);
  color: var(--hb-error-text);
  border: 1px solid var(--hb-error-border);
  font-size: 14px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.hb-confirm {
  padding: 10px 12px;
  border-radius: 8px;
  background: var(--hb-strong-bg);
  color: var(--hb-text);
  border: 1px solid var(--hb-strong);
  font-size: 13.5px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.hb-confirm-actions {
  display: flex;
  gap: 6px;
  flex-shrink: 0;
}

.hb-footer {
  padding: 10px 14px;
  border-top: 1px solid var(--hb-border);
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.hb-shortcut-hint {
  font-size: 11.5px;
  color: var(--hb-muted);
}

.hb-btn {
  padding: 7px 14px;
  border-radius: 8px;
  border: 1px solid var(--hb-border);
  background: var(--hb-surface);
  color: var(--hb-text);
  font-size: 13.5px;
  font-weight: 600;
  cursor: pointer;
}

.hb-btn.primary {
  background: var(--hb-accent);
  color: var(--hb-accent-text);
  border-color: var(--hb-accent);
}

.hb-btn.strong {
  background: var(--hb-strong);
  color: #111827;
  border-color: var(--hb-strong);
}

.hb-btn:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}
`;

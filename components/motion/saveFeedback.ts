const RECENT_MS = 15_000;
const SHOW_MS = 1600;

let last: { button: HTMLButtonElement; at: number } | null = null;

/** Remembers the button behind the current action. */
export function trackActions() {
  const remember = (event: Event) => {
    const button = (event.target as Element).closest?.("button");
    if (button) last = { button, at: Date.now() };
  };
  document.addEventListener("click", remember, true);
  return () => document.removeEventListener("click", remember, true);
}

/** Puts a checkmark on that button once its action has succeeded. */
export function markActionDone() {
  const action = last;
  last = null;
  if (!action?.button.isConnected || Date.now() - action.at > RECENT_MS) return;
  action.button.setAttribute("data-done", "");
  setTimeout(() => action.button.removeAttribute("data-done"), SHOW_MS);
}

const easeOut = (t: number) => 1 - (1 - t) ** 3;

/** Calls `step` with eased progress from 0 to 1. Returns a cancel function. */
export function tween(duration: number, step: (progress: number) => void) {
  let frame = 0;
  let start: number | undefined;
  const tick = (now: number) => {
    start ??= now;
    const t = Math.min(1, (now - start) / duration);
    step(easeOut(t));
    if (t < 1) frame = requestAnimationFrame(tick);
  };
  frame = requestAnimationFrame(tick);
  return () => cancelAnimationFrame(frame);
}

export const LOADER_DONE_EVENT = "tableos-loader-done";

/** Time until the entrance animations around `node` have brought it into view. */
function entranceWait(node: Element) {
  let wait = 0;
  for (let element: Element | null = node; element; element = element.parentElement) {
    for (const animation of element.getAnimations?.() ?? []) {
      const timing = animation.effect?.getComputedTiming();
      if (!timing || timing.iterations === Infinity || timing.fill !== "backwards") continue;
      const visibleAt = Number(timing.delay) + Number(timing.duration) / 2;
      wait = Math.max(wait, visibleAt - Number(animation.currentTime ?? 0));
    }
  }
  return wait;
}

/** Runs `run` once `node` has entered and is on screen. Returns a cancel function. */
export function whenVisible(node: Element, run: () => () => void) {
  let cancel: (() => void) | undefined;
  let timer: ReturnType<typeof setTimeout>;
  const observer = new IntersectionObserver((entries) => {
    if (!entries.some((entry) => entry.isIntersecting)) return;
    observer.disconnect();
    timer = setTimeout(() => (cancel = run()), entranceWait(node));
  });
  observer.observe(node);
  return () => {
    observer.disconnect();
    clearTimeout(timer);
    cancel?.();
  };
}

/** Runs `run` now, or once the page loader has left the screen. */
export function afterLoader(run: () => () => void) {
  if (!document.querySelector("[data-page-loader]")) return run();
  let cancel: (() => void) | undefined;
  const start = () => (cancel = run());
  window.addEventListener(LOADER_DONE_EVENT, start, { once: true });
  return () => {
    window.removeEventListener(LOADER_DONE_EVENT, start);
    cancel?.();
  };
}

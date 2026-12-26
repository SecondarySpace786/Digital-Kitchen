import { TIMING } from "@/lib/motion/timing";
import { motionOn } from "./motionStore";

const EXIT: Keyframe[] = [{ opacity: 1 }, { opacity: 0 }];
const SHRINK: Keyframe[] = [{ transform: "none" }, { transform: "translateY(6px) scale(0.97)" }];

/** Fades out a still copy of an element that is about to disappear. */
export function playExit(node: Element, box?: DOMRect) {
  if (!motionOn() || document.hidden) return;
  const ghost = node.cloneNode(true) as HTMLElement;
  const scrolled = [...node.querySelectorAll("*")].map((el, i) => [i, el.scrollTop] as const).filter(([, top]) => top);
  queueMicrotask(() => {
    // Still attached means React only re-ran the ref, so nothing left the page.
    if (node.isConnected) return;
    ghost.inert = true;
    ghost.setAttribute("aria-hidden", "true");
    ghost.dataset.ghost = "";
    if (box) {
      Object.assign(ghost.style, {
        position: "fixed",
        left: `${box.left}px`,
        top: `${box.top}px`,
        width: `${box.width}px`,
        height: `${box.height}px`,
        margin: "0",
        zIndex: "20",
      });
    }
    document.body.append(ghost);
    const copies = ghost.querySelectorAll("*");
    for (const [index, top] of scrolled) copies[index].scrollTop = top;
    const timing = { duration: TIMING.exit, easing: "ease-in", fill: "forwards" as const };
    ghost.animate(EXIT, timing).finished.finally(() => ghost.remove());
    if (!box) ghost.lastElementChild?.animate(SHRINK, timing);
  });
}

/** Ref callback giving a modal, drawer or toast an exit animation. */
export function exitMotion(node: HTMLElement | null) {
  if (!node) return;
  return () => playExit(node);
}

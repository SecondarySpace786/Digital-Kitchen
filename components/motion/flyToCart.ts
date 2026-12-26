import { motionOn } from "./motionStore";

/** A dot travels from the pressed button to the element marked `data-cart-target`. */
export function flyToCart({ target }: { target: EventTarget }) {
  const source = (target as Element).closest?.("[data-add-to-cart]");
  if (!source || !motionOn("buttons")) return;
  const from = source.getBoundingClientRect();
  // With an empty cart the bar is not on screen yet, so aim at where it appears.
  const to = document.querySelector("[data-cart-target]")?.getBoundingClientRect();
  const x = to ? to.left + to.width / 2 : window.innerWidth / 2;
  const y = to ? to.top + to.height / 2 : window.innerHeight - 40;

  const dot = document.createElement("span");
  dot.setAttribute("aria-hidden", "true");
  dot.className = "pointer-events-none fixed z-50 h-3 w-3 rounded-full bg-amber-500 shadow";
  dot.style.left = `${from.left + from.width / 2}px`;
  dot.style.top = `${from.top + from.height / 2}px`;
  document.body.append(dot);
  const travel = `translate(${x - from.left - from.width / 2}px, ${y - from.top - from.height / 2}px) scale(0.4)`;
  dot
    .animate([{ transform: "none" }, { transform: travel, opacity: 0.6 }], { duration: 450, easing: "cubic-bezier(0.5, 0, 0.75, 1)" })
    .finished.finally(() => dot.remove());
}

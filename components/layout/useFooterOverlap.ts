"use client";

import { useEffect, useState } from "react";

/** Height in pixels of the matched element that is currently inside the viewport. */
export function useFooterOverlap(selector: string) {
  const [overlap, setOverlap] = useState(0);

  useEffect(() => {
    const footer = document.querySelector(selector);
    if (!footer) return;

    let frame = 0;
    const measure = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const visible = window.innerHeight - footer.getBoundingClientRect().top;
        setOverlap(Math.max(0, Math.round(visible)));
      });
    };

    // Scrolling is only tracked while the footer is on screen.
    const intersection = new IntersectionObserver(([entry]) => {
      const method = entry.isIntersecting ? "addEventListener" : "removeEventListener";
      window[method]("scroll", measure, { passive: true });
      measure();
    });
    // Content that loads or collapses moves the footer without any scrolling.
    const resize = new ResizeObserver(measure);

    intersection.observe(footer);
    resize.observe(document.body);
    window.addEventListener("resize", measure);
    return () => {
      cancelAnimationFrame(frame);
      intersection.disconnect();
      resize.disconnect();
      window.removeEventListener("scroll", measure);
      window.removeEventListener("resize", measure);
    };
  }, [selector]);

  return overlap;
}

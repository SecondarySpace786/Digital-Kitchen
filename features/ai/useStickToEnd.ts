"use client";

import { useCallback, useEffect, useRef, useState } from "react";

const NEAR_PX = 80;

/** Follows new content only while the reader is at the end. Someone who scrolled up keeps their place. */
export function useStickToEnd(active: boolean, content: unknown) {
  const ref = useRef<HTMLDivElement>(null);
  const following = useRef(true);
  const [away, setAway] = useState(false);

  useEffect(() => {
    const list = ref.current;
    if (!active || !list || !following.current) return;
    list.scrollTop = list.scrollHeight;
  }, [active, content]);

  const onScroll = useCallback(() => {
    const list = ref.current;
    if (!list) return;
    following.current = list.scrollHeight - list.scrollTop - list.clientHeight < NEAR_PX;
    setAway(!following.current);
  }, []);
  const toEnd = useCallback(() => {
    following.current = true;
    setAway(false);
    if (ref.current) ref.current.scrollTop = ref.current.scrollHeight;
  }, []);
  return { ref, away, toEnd, onScroll };
}

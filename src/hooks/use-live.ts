"use client";
import { useEffect, useRef, useState } from "react";
import type { LiveTable } from "@/lib/live";

export type LiveState = "connecting" | "live" | "offline";

/**
 * Subscribe to server-pushed changes. `onChange` is called (debounced) whenever one of `tables` changes, and once more
 * after every (re)connect so nothing is missed while offline. Pair it with a slow fallback poll for safety.
 */
export function useLive(tables: LiveTable[], onChange: () => void, debounceMs = 400): LiveState {
  const [state, setState] = useState<LiveState>("connecting");
  const cb = useRef(onChange);
  useEffect(() => {
    cb.current = onChange;
  });
  const key = tables.join(",");

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const fire = () => {
      clearTimeout(timer);
      timer = setTimeout(() => cb.current(), debounceMs);
    };
    const es = new EventSource(`/api/live?tables=${key}`);
    let opened = false;
    es.onopen = () => {
      setState("live");
      if (opened) fire(); // reconnect: catch up
      opened = true;
    };
    es.onmessage = fire;
    es.onerror = () => setState(es.readyState === EventSource.CLOSED ? "offline" : "connecting");
    return () => {
      clearTimeout(timer);
      es.close();
    };
  }, [key, debounceMs]);

  return state;
}

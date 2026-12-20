"use client";

import { useCallback, useSyncExternalStore } from "react";
import type { Density } from "./orders-table";

const KEY = "mendeez.orders.density";
const listeners = new Set<() => void>();

function read(): Density {
  try {
    return window.localStorage.getItem(KEY) === "compact" ? "compact" : "comfortable";
  } catch {
    return "comfortable";
  }
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  window.addEventListener("storage", cb);
  return () => {
    listeners.delete(cb);
    window.removeEventListener("storage", cb);
  };
}

/** Table density persisted in localStorage; the server snapshot is always "comfortable" so hydration never mismatches. */
export function useDensity(): [Density, (d: Density) => void] {
  const density = useSyncExternalStore(subscribe, read, () => "comfortable" as Density);
  const set = useCallback((d: Density) => {
    try {
      window.localStorage.setItem(KEY, d);
    } catch {
      /* storage unavailable (private mode) – still update in this session below */
    }
    listeners.forEach((l) => l());
  }, []);
  return [density, set];
}

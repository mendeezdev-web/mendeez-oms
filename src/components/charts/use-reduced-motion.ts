"use client";
import { useSyncExternalStore } from "react";

const q = "(prefers-reduced-motion: reduce)";
function subscribe(cb: () => void) {
  const m = window.matchMedia(q);
  m.addEventListener("change", cb);
  return () => m.removeEventListener("change", cb);
}
/** true when the user asked for reduced motion: pass `!reduced` to recharts `isAnimationActive`. */
export function useReducedMotion() {
  return useSyncExternalStore(subscribe, () => window.matchMedia(q).matches, () => false);
}

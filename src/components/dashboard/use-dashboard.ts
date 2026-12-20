"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useLive } from "@/hooks/use-live";
import { api } from "@/lib/fetcher";
import { redirectOn401 } from "@/components/orders/handle-auth";
import type { DashboardData } from "@/lib/dashboard/types";

/** Fallback only: order / sync changes are pushed over /api/live. */
const POLL_MS = 60_000;

interface State {
  data: DashboardData | null;
  error: string | null;
  updatedAt: number | null;
}

const fingerprint = (d: DashboardData) => JSON.stringify(d, (k, v) => (k === "generatedAt" ? undefined : v));

/** Loads /api/dashboard, refetches on live order/sync changes (60s fallback poll), keeps the previous render while refetching. Stable `data` identity when nothing changed (so charts don't re-animate on every poll). */
export function useDashboard(days: number) {
  const [state, setState] = useState<State>({ data: null, error: null, updatedAt: null });
  const seq = useRef(0);

  const load = useCallback(() => {
    const id = ++seq.current;
    return api<DashboardData>(`/api/dashboard?days=${days}`).then(
      (next) => {
        if (id !== seq.current) return;
        setState((prev) => ({
          data: prev.data && fingerprint(prev.data) === fingerprint(next) ? prev.data : next,
          error: null,
          updatedAt: Date.now(),
        }));
      },
      (e: unknown) => {
        if (id !== seq.current) return;
        if (redirectOn401(e)) return;
        setState((prev) => ({ ...prev, error: e instanceof Error ? e.message : "Failed to load the dashboard" }));
      },
    );
  }, [days]);

  useEffect(() => {
    const seqRef = seq;
    void load();
    const timer = setInterval(() => {
      if (!document.hidden) void load();
    }, POLL_MS);
    return () => {
      clearInterval(timer);
      seqRef.current++;
    };
  }, [load]);

  const live = useLive(["orders", "sync_runs"], () => void load());

  /** true while the first load, or a reload for another period, is in flight. */
  const loading = !state.error && (!state.data || state.data.days !== days);
  return { ...state, loading, live, refresh: load };
}

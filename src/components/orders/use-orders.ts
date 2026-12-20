"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useLive } from "@/hooks/use-live";
import { api } from "@/lib/fetcher";
import type { Order, OrdersListResponse } from "@/lib/types";
import { PAGE_SIZE } from "./api";
import { redirectOn401 } from "./handle-auth";
import type { Tab } from "./stage-actions";

/** Safety net only: changes arrive instantly over /api/live; this covers a dropped stream. */
const POLL_MS = 60_000;
/** New rows stay fully highlighted this long, then fade out. */
const HIGHLIGHT_ON_MS = 400;
const HIGHLIGHT_TOTAL_MS = 2_200;

interface State {
  key: string;
  data: OrdersListResponse | null;
  error: string | null;
}

/** Rows that just appeared through a refresh: "on" = solid highlight, "fade" = fading back to normal. */
export interface RowHighlight {
  ids: ReadonlySet<string>;
  phase: "on" | "fade";
}

interface Seen {
  key: string;
  ids: Set<string>;
  newest: number;
}

/** `filter` is the comma-separated quick-filter keys ('' = none). `onNewOrders` fires when a silent refresh of the first page brings in new orders. */
export function useOrders({
  stage,
  q,
  page,
  filter = "",
  onNewOrders,
}: {
  stage: Tab;
  q: string;
  page: number;
  filter?: string;
  onNewOrders?: (orders: Order[]) => void;
}) {
  const key = `${stage}|${q}|${filter}|${page}`;
  const [state, setState] = useState<State | null>(null);
  const [counts, setCounts] = useState<OrdersListResponse["counts"] | null>(null);
  const [updatedAt, setUpdatedAt] = useState<number | null>(null);
  const [highlight, setHighlight] = useState<RowHighlight | null>(null);
  const seq = useRef(0);
  const seen = useRef<Seen | null>(null);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const newCb = useRef(onNewOrders);
  useEffect(() => {
    newCb.current = onNewOrders;
  });

  const load = useCallback(() => {
    const id = ++seq.current;
    const params = new URLSearchParams();
    if (stage !== "all") params.set("stage", stage);
    if (q) params.set("q", q);
    if (filter) params.set("filter", filter);
    params.set("limit", String(PAGE_SIZE));
    params.set("offset", String((page - 1) * PAGE_SIZE));
    return api<OrdersListResponse>(`/api/orders?${params.toString()}`).then(
      (data) => {
        if (id !== seq.current) return;
        // Which rows are new since the previous load of this same view? (first page only)
        const prev = seen.current && seen.current.key === key ? seen.current : null;
        const ids = new Set(data.orders.map((o) => o.id));
        const newest = data.orders.reduce((m, o) => Math.max(m, Date.parse(o.createdAt) || 0), 0);
        seen.current = { key, ids, newest };
        if (prev && page === 1) {
          const fresh = data.orders.filter((o) => !prev.ids.has(o.id));
          if (fresh.length > 0) {
            // A row can also appear because a stage changed; only genuinely newer orders get a toast.
            const placed = prev.ids.size === 0 ? fresh : fresh.filter((o) => (Date.parse(o.createdAt) || 0) > prev.newest);
            if (placed.length > 0) newCb.current?.(placed);
            timers.current.forEach(clearTimeout);
            setHighlight({ ids: new Set(fresh.map((o) => o.id)), phase: "on" });
            timers.current = [
              setTimeout(() => setHighlight((h) => (h ? { ...h, phase: "fade" } : h)), HIGHLIGHT_ON_MS),
              setTimeout(() => setHighlight(null), HIGHLIGHT_TOTAL_MS),
            ];
          }
        }
        setState({ key, data, error: null });
        setCounts(data.counts);
        setUpdatedAt(Date.now());
      },
      (e: unknown) => {
        if (id !== seq.current) return;
        if (redirectOn401(e)) return;
        const message = e instanceof Error ? e.message : "Failed to load orders";
        // A failed background refresh must not wipe rows that are already on screen.
        setState((prevState) => (prevState && prevState.key === key && prevState.data ? prevState : { key, data: null, error: message }));
      },
    );
  }, [key, stage, q, page, filter]);

  useEffect(() => {
    const seqRef = seq;
    void load();
    const timer = setInterval(() => {
      if (!document.hidden) void load();
    }, POLL_MS);
    return () => {
      clearInterval(timer);
      seqRef.current++; // drop any in-flight response for the old key
    };
  }, [load]);

  useEffect(() => {
    const t = timers;
    return () => t.current.forEach(clearTimeout);
  }, []);

  // Server-pushed changes: refetch silently (the skeleton only ever shows for a view that has no data yet).
  const live = useLive(["orders", "order_events"], () => void load());

  const current = state && state.key === key ? state : null;
  return {
    data: current?.data ?? null,
    error: current?.error ?? null,
    loading: current === null,
    counts,
    updatedAt,
    live,
    highlight: current ? highlight : null,
    refresh: load,
  };
}

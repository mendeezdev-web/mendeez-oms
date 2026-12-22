"use client";
import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import { AlertCircle, AlertTriangle, ChevronDown, ChevronLeft, ChevronRight, RefreshCw, ScrollText } from "lucide-react";
import { useLive } from "@/hooks/use-live";
import { api } from "@/lib/fetcher";
import { PageHeader } from "@/components/app/app-shell";
import { LiveIndicator } from "@/components/app/live-indicator";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import type { LogRow } from "@/app/api/logs/route";

const LEVELS = ["all", "error", "warn", "info"] as const;
const SOURCES = ["all", "shopify", "gtech", "postex", "mnp", "oms", "sync", "webhook", "system"] as const;
const LIMITS = [50, 100, 200, 500];
/** Safety net while Live is on: new entries are pushed over /api/live. */
const FALLBACK_MS = 60_000;

const selectCls =
  "h-8 rounded-lg border border-input bg-transparent px-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:scheme-dark dark:bg-input/30 [&>option]:bg-popover [&>option]:text-popover-foreground";

function LevelBadge({ level }: { level: string }) {
  if (level === "error") return <Badge variant="destructive"><AlertCircle />error</Badge>;
  if (level === "warn") return <Badge className="bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300"><AlertTriangle />warn</Badge>;
  return <Badge variant="secondary">{level}</Badge>;
}

function fmt(at: string) {
  const d = new Date(at);
  return isNaN(d.getTime()) ? at : d.toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

export function LogsView() {
  const [level, setLevel] = useState<string>("all");
  const [source, setSource] = useState<string>("all");
  const [search, setSearch] = useState("");
  const [q, setQ] = useState("");
  const [limit, setLimit] = useState(100); // rows per page
  const [pageState, setPageState] = useState({ key: "", page: 1 });
  const [auto, setAuto] = useState(true); // "Live" toggle
  const [logs, setLogs] = useState<LogRow[] | null>(null);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState<Set<string>>(new Set());
  const seq = useRef(0);

  // The page resets to 1 whenever the filters, search or page size change.
  const viewKey = `${level}|${source}|${q}|${limit}`;
  const page = pageState.key === viewKey ? pageState.page : 1;
  const setPage = (p: number) => setPageState({ key: viewKey, page: p });
  const pageCount = Math.max(1, Math.ceil(total / limit));

  // debounce search box
  useEffect(() => {
    const t = setTimeout(() => setQ(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);

  const load = useCallback(async (silent = false) => {
    const my = ++seq.current;
    if (!silent) setLoading(true);
    try {
      const params = new URLSearchParams({ level, source, limit: String(limit), offset: String((page - 1) * limit) });
      if (q) params.set("q", q);
      const res = await api<{ logs: LogRow[]; total: number }>(`/api/logs?${params}`);
      if (my === seq.current) {
        setLogs(res.logs);
        setTotal(res.total ?? res.logs.length);
        setError(null);
      }
    } catch (e) {
      if (my === seq.current) setError(e instanceof Error ? e.message : String(e));
    } finally {
      if (my === seq.current) setLoading(false);
    }
  }, [level, source, q, limit, page]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  useEffect(() => {
    if (!auto) return;
    const t = setInterval(() => {
      if (!document.hidden && page === 1) void load(true);
    }, FALLBACK_MS);
    return () => clearInterval(t);
  }, [auto, load, page]);

  // Live: refetch silently whenever a log line is written (no spinner, rows stay put). Off = no background refetching at all.
  // On page 2 and later nothing refreshes by itself: new entries would shift the rows you are reading.
  const liveState = useLive(["system_logs"], () => {
    if (auto && page === 1) void load(true);
  });

  const toggle = (id: string) =>
    setOpen((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  return (
    <>
    <PageHeader
      title="Logs"
      description="Errors and events from Shopify, GTECH, couriers, webhooks and sync runs."
      actions={auto ? <LiveIndicator state={liveState} /> : undefined}
    />
    <div className="space-y-4 p-6">
      <div className="flex flex-wrap items-center gap-2">
        <Input className="w-64" placeholder="Search message or source…" value={search} onChange={(e) => setSearch(e.target.value)} />
        <select className={selectCls} value={level} onChange={(e) => setLevel(e.target.value)} aria-label="Level">
          {LEVELS.map((l) => (
            <option key={l} value={l}>
              {l === "all" ? "All levels" : l}
            </option>
          ))}
        </select>
        <select className={selectCls} value={source} onChange={(e) => setSource(e.target.value)} aria-label="Source">
          {SOURCES.map((s) => (
            <option key={s} value={s}>
              {s === "all" ? "All sources" : s}
            </option>
          ))}
        </select>
        <select className={selectCls} value={limit} onChange={(e) => setLimit(Number(e.target.value))} aria-label="Rows per page">
          {LIMITS.map((l) => (
            <option key={l} value={l}>
              {l} per page
            </option>
          ))}
        </select>
        <div className="ml-auto flex items-center gap-3">
          <label className="flex cursor-pointer items-center gap-2 text-sm">
            <Checkbox checked={auto} onCheckedChange={(v) => setAuto(!!v)} /> Live
          </label>
          <Button variant="outline" onClick={() => void load()} disabled={loading}>
            <RefreshCw className={cn(loading && "animate-spin")} /> Refresh
          </Button>
        </div>
      </div>

      {error && <div className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</div>}

      <div className="rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-8" />
              <TableHead className="w-40">Time</TableHead>
              <TableHead className="w-24">Level</TableHead>
              <TableHead className="w-28">Source</TableHead>
              <TableHead>Message</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {logs === null &&
              Array.from({ length: 6 }).map((_, i) => (
                <TableRow key={i}>
                  <TableCell colSpan={5}>
                    <Skeleton className="h-5 w-full" />
                  </TableCell>
                </TableRow>
              ))}
            {logs?.length === 0 && (
              <TableRow>
                <TableCell colSpan={5} className="py-16 text-center text-muted-foreground">
                  <ScrollText className="mx-auto mb-2 size-8 opacity-40" />
                  No log entries match these filters.
                </TableCell>
              </TableRow>
            )}
            {logs?.map((l) => {
              const hasMeta = l.meta && Object.keys(l.meta).length > 0;
              const isOpen = open.has(l.id);
              return (
                <Fragment key={l.id}>
                  <TableRow className={cn(hasMeta && "cursor-pointer")} onClick={() => hasMeta && toggle(l.id)}>
                    <TableCell className="text-muted-foreground">{hasMeta ? isOpen ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" /> : null}</TableCell>
                    <TableCell className="whitespace-nowrap text-xs text-muted-foreground">{fmt(l.at)}</TableCell>
                    <TableCell>
                      <LevelBadge level={l.level} />
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline">{l.source}</Badge>
                    </TableCell>
                    <TableCell className="max-w-0 whitespace-normal break-words">{l.message}</TableCell>
                  </TableRow>
                  {hasMeta && isOpen && (
                    <TableRow>
                      <TableCell />
                      <TableCell colSpan={4}>
                        <pre className="max-h-72 overflow-auto rounded-md bg-muted p-3 text-xs">{JSON.stringify(l.meta, null, 2)}</pre>
                      </TableCell>
                    </TableRow>
                  )}
                </Fragment>
              );
            })}
          </TableBody>
        </Table>
      </div>
      {logs && total > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
          <span>
            Showing {(page - 1) * limit + 1}–{(page - 1) * limit + logs.length} of {total}, newest first
          </span>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" aria-label="Previous page" disabled={page <= 1 || loading} onClick={() => setPage(page - 1)}>
              <ChevronLeft /> Previous
            </Button>
            <span className="tabular-nums">
              Page {page} of {pageCount}
            </span>
            <Button variant="outline" size="sm" aria-label="Next page" disabled={page >= pageCount || loading} onClick={() => setPage(page + 1)}>
              Next <ChevronRight />
            </Button>
          </div>
        </div>
      )}
    </div>
    </>
  );
}

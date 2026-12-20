"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Eye, Loader2, Play, Square } from "lucide-react";
import { toast } from "sonner";
import { useLive } from "@/hooks/use-live";
import { api } from "@/lib/fetcher";
import { PageHeader } from "@/components/app/app-shell";
import { LiveIndicator } from "@/components/app/live-indicator";
import { handleAuthError, redirectOn401, useCan } from "@/components/orders/handle-auth";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { DryRunResult, RunProgress, SyncRunView, SyncStatusResponse } from "@/lib/sync/types";
import { FailedLocationBanner, RunSummary } from "./run-summary";
import { RunsTab } from "./runs-tab";
import { PreviewTab } from "./preview-tab";
import { UnmatchedTab } from "./unmatched-tab";
import { TotalsTab } from "./totals-tab";
import { ProductCheckTab } from "./product-check-tab";
import { errText, fmtNum, sleep } from "./format";

const MAX_RETRIES = 3;
const MAX_BUSY_WAITS = 60;

function LiveProgress({ run }: { run: SyncRunView }) {
  const pct = run.totalVariants > 0 ? Math.min(100, Math.round((run.processed / run.totalVariants) * 100)) : 0;
  const planning = run.phase === "plan";
  return (
    <div className="animate-in space-y-2 rounded-lg border bg-card p-4 duration-300 fade-in-0 slide-in-from-bottom-2 motion-reduce:animate-none">
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <span className="font-medium">
          {planning ? "Planning: loading GTECH stock from all locations and the Shopify catalog…" : `Applying changes to Shopify: ${fmtNum(run.processed)} / ${fmtNum(run.totalVariants)} variants processed`}
        </span>
        {!planning && <span className="font-medium tabular-nums text-foreground">{pct}%</span>}
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={planning ? undefined : pct} aria-valuemin={0} aria-valuemax={100}>
        <div className={planning ? "h-full w-1/3 animate-pulse rounded-full bg-primary" : "h-full rounded-full bg-primary transition-[width] duration-500 ease-out motion-reduce:transition-none"} style={planning ? undefined : { width: `${pct}%` }} />
      </div>
      <div className="flex flex-wrap gap-x-6 gap-y-1 text-xs text-muted-foreground">
        <span>Updated <b className="text-foreground tabular-nums">{fmtNum(run.updated)}</b></span>
        <span>Set to 0 <b className="text-foreground tabular-nums">{fmtNum(run.setToZero)}</b></span>
        <span>Unchanged <b className="text-foreground tabular-nums">{fmtNum(run.unchanged)}</b></span>
        <span>Skipped <b className="text-foreground tabular-nums">{fmtNum(run.skipped)}</b></span>
        <span>Errors <b className={run.errors ? "text-destructive tabular-nums" : "text-foreground tabular-nums"}>{fmtNum(run.errors)}</b></span>
        {!planning && <span>Queue <b className="text-foreground tabular-nums">{fmtNum(run.cursor)} / {fmtNum(run.plannedChanges)}</b></span>}
      </div>
    </div>
  );
}

const isAuthError = (e: unknown) => [401, 403].includes((e as { status?: number } | null)?.status ?? 0);

export function InventorySyncClient() {
  const can = useCan();
  const [status, setStatus] = useState<SyncStatusResponse | null>(null);
  const [statusLoading, setStatusLoading] = useState(true);
  const [statusError, setStatusError] = useState<string | null>(null);

  const [running, setRunning] = useState(false);
  const [live, setLive] = useState<SyncRunView | null>(null);
  const [runError, setRunError] = useState<string | null>(null);
  const stopRef = useRef(false);

  const [tab, setTab] = useState("runs");
  const [dry, setDry] = useState<DryRunResult | null>(null);
  const [dryLoading, setDryLoading] = useState(false);
  const [dryError, setDryError] = useState<string | null>(null);
  const [reportKey, setReportKey] = useState(0);

  // Id of the newest finished run we have seen: when it changes (a run finished elsewhere) the open report tabs reload.
  const lastFinished = useRef<string | null | undefined>(undefined);
  const runningRef = useRef(false);
  useEffect(() => {
    runningRef.current = running;
  });

  const refresh = useCallback(async () => {
    try {
      const next = await api<SyncStatusResponse>("/api/sync/status");
      const finished = next.latest && next.latest.status !== "running" ? next.latest.runId : null;
      if (lastFinished.current !== undefined && finished && finished !== lastFinished.current) setReportKey((k) => k + 1);
      lastFinished.current = finished;
      setStatus(next);
      setStatusError(null);
    } catch (e) {
      if (!redirectOn401(e)) setStatusError(errText(e));
    } finally {
      setStatusLoading(false);
    }
  }, []);

  useEffect(() => {
    let alive = true;
    api<SyncStatusResponse>("/api/sync/status")
      .then((d) => {
        if (!alive) return;
        lastFinished.current = d.latest && d.latest.status !== "running" ? d.latest.runId : null;
        setStatus(d);
        setStatusError(null);
      })
      .catch((e) => alive && !redirectOn401(e) && setStatusError(errText(e)))
      .finally(() => alive && setStatusLoading(false));
    return () => { alive = false; };
  }, []);

  // Follow a run that is driven elsewhere (cron / another tab) while this page is open.
  const latest = status?.latest ?? null;
  const externallyRunning = latest?.status === "running" && !running;
  // Runs pushed over /api/live reload the status (and, once a run finishes, the open report). The slow poll is only a safety net;
  // while the button-driven loop is running it owns the progress display, so live reloads stay out of its way.
  const liveState = useLive(["sync_runs"], () => {
    if (!runningRef.current) void refresh();
  });
  useEffect(() => {
    const t = setInterval(() => {
      if (!document.hidden && !runningRef.current) void refresh();
    }, externallyRunning ? 5000 : 60_000);
    return () => clearInterval(t);
  }, [externallyRunning, refresh]);

  async function runSync() {
    setRunning(true);
    setRunError(null);
    stopRef.current = false;
    let retries = 0, busy = 0;
    try {
      for (;;) {
        let p: RunProgress;
        try {
          p = await api<RunProgress>("/api/sync/run", { method: "POST", json: { trigger: "manual" } });
          retries = 0;
        } catch (e) {
          if (isAuthError(e) || ++retries > MAX_RETRIES) throw e;
          await sleep(1500 * retries);
          continue;
        }
        setLive(p.summary);
        if (p.done) {
          const s = p.summary;
          if (s.status === "failed") toast.error(s.message ?? "Sync failed");
          else if (s.status === "partial") toast.warning(`Sync finished with ${s.errors} error(s)`);
          else toast.success(`Sync complete – ${fmtNum(s.updated)} updated, ${fmtNum(s.setToZero)} set to 0`);
          break;
        }
        if (p.busy) {
          if (++busy > MAX_BUSY_WAITS) throw new Error("The run is being processed elsewhere and did not finish. Check back shortly – it will resume automatically.");
          await sleep(2500);
        } else busy = 0;
        if (stopRef.current) {
          toast.info("Stopped. The run can be resumed – click “Run sync now” again.");
          break;
        }
      }
    } catch (e) {
      if (!handleAuthError(e)) {
        const m = errText(e);
        setRunError(m);
        toast.error(`Sync interrupted: ${m}`);
      }
    } finally {
      setRunning(false);
      setLive(null);
      setReportKey((k) => k + 1);
      await refresh();
    }
  }

  async function preview() {
    setTab("preview");
    setDryLoading(true);
    setDryError(null);
    try {
      setDry(await api<DryRunResult>("/api/sync/dry-run"));
    } catch (e) {
      setDry(null);
      if (!handleAuthError(e)) setDryError(errText(e));
    } finally {
      setDryLoading(false);
    }
  }

  const shown = live ?? (latest?.status === "running" ? latest : null);
  return (
    <>
      <PageHeader
        title="Inventory Sync"
        description="GTECH stock (all active locations, minus the buffer) → Shopify available quantity. Runs automatically every 15 minutes."
        actions={
          <>
            <LiveIndicator state={liveState} />
            {can("inventory.view") && (
              <Button variant="outline" onClick={preview} disabled={dryLoading || running}>
                {dryLoading ? <Loader2 className="animate-spin" /> : <Eye />} Preview changes (dry run)
              </Button>
            )}
            {can("inventory.run") &&
              (running ? (
                <Button variant="destructive" onClick={() => (stopRef.current = true)}><Square /> Stop after this step</Button>
              ) : (
                <Button onClick={runSync} disabled={dryLoading}><Play /> Run sync now</Button>
              ))}
          </>
        }
      />
      <div className="space-y-5 p-6">
        <FailedLocationBanner run={latest} />
        {runError && (
          <div role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
            Sync interrupted: {runError}. Progress is saved – click “Run sync now” to resume.
          </div>
        )}
        {running && !shown && (
          <div className="flex items-center gap-2 rounded-lg border p-4 text-sm"><Loader2 className="size-4 animate-spin" /> Starting sync…</div>
        )}
        {shown && <LiveProgress run={shown} />}
        {statusError && !status && <p className="text-sm text-destructive">Could not load sync status: {statusError}</p>}
        <RunSummary run={shown && shown.status !== "running" ? shown : latest} loading={statusLoading} />

        <Tabs value={tab} onValueChange={(v) => setTab(String(v))}>
          <TabsList>
            <TabsTrigger value="runs">Runs</TabsTrigger>
            <TabsTrigger value="preview">Preview</TabsTrigger>
            <TabsTrigger value="unmatched">Unmatched barcodes</TabsTrigger>
            <TabsTrigger value="totals">Totals</TabsTrigger>
            <TabsTrigger value="product">Product check</TabsTrigger>
          </TabsList>
          <TabsContent value="runs" className="pt-3"><RunsTab runs={status?.runs ?? []} loading={statusLoading} error={statusError} /></TabsContent>
          <TabsContent value="preview" className="pt-3"><PreviewTab result={dry} loading={dryLoading} error={dryError} /></TabsContent>
          <TabsContent value="unmatched" className="pt-3"><UnmatchedTab refreshKey={reportKey} /></TabsContent>
          <TabsContent value="totals" className="pt-3"><TotalsTab refreshKey={reportKey} /></TabsContent>
          <TabsContent value="product" className="pt-3"><ProductCheckTab /></TabsContent>
        </Tabs>
      </div>
    </>
  );
}

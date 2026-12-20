"use client";

import { useState } from "react";
import { AlertTriangle, Loader2, RefreshCw } from "lucide-react";
import { PageHeader } from "@/components/app/app-shell";
import { LiveIndicator } from "@/components/app/live-indicator";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { AttentionCard } from "./attention-card";
import { KpiTiles } from "./kpi-tiles";
import { OrdersPerDayCard } from "./orders-per-day";
import { PipelineCard } from "./pipeline-chart";
import { Reveal } from "./reveal";
import { Segmented } from "./segmented";
import { CourierSplitCard, PaymentMixCard } from "./split-bar";
import { SyncCard } from "./sync-card";
import { useDashboard } from "./use-dashboard";

function CardSkeleton({ className, h = "h-64" }: { className?: string; h?: string }) {
  return (
    <Card className={className}>
      <CardHeader className="gap-2">
        <Skeleton className="h-5 w-40" />
        <Skeleton className="h-4 w-64 max-w-full" />
      </CardHeader>
      <CardContent>
        <Skeleton className={cn("w-full", h)} />
      </CardContent>
    </Card>
  );
}

export function DashboardView() {
  const [days, setDays] = useState<14 | 30>(14);
  const { data, error, loading, updatedAt, live, refresh } = useDashboard(days);
  const [refreshing, setRefreshing] = useState(false);

  const onRefresh = () => {
    setRefreshing(true);
    void refresh().finally(() => setRefreshing(false));
  };

  return (
    <>
      <PageHeader
        title="Dashboard"
        description="Live view of the order pipeline, courier bookings and inventory sync"
        actions={
          <>
            <LiveIndicator state={live} />
            {updatedAt && (
              <span className="hidden text-xs text-muted-foreground sm:inline">
                Updated {new Date(updatedAt).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}
              </span>
            )}
            <Segmented
              label="Period"
              value={days}
              onChange={setDays}
              options={[
                { value: 14, label: "14 days" },
                { value: 30, label: "30 days" },
              ]}
            />
            <Button variant="outline" size="icon-sm" onClick={onRefresh} aria-label="Refresh dashboard" disabled={refreshing}>
              {refreshing ? <Loader2 className="animate-spin" /> : <RefreshCw />}
            </Button>
          </>
        }
      />

      <div className="mx-auto max-w-[1400px] space-y-4 p-4 md:p-6" aria-busy={loading}>
        {error && (
          <div role="alert" className="flex flex-wrap items-center gap-3 rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm">
            <AlertTriangle className="size-4 shrink-0 text-destructive" aria-hidden />
            <span className="flex-1">
              <span className="font-medium">Couldn&apos;t refresh the dashboard.</span> <span className="text-muted-foreground">{error}</span>
              {data && <span className="text-muted-foreground"> Showing the last loaded numbers.</span>}
            </span>
            <Button variant="outline" size="sm" onClick={onRefresh}>
              Try again
            </Button>
          </div>
        )}

        {!data && !error && (
          <>
            <KpiTiles data={null} loading />
            <div className="grid gap-4 lg:grid-cols-3">
              <CardSkeleton className="lg:col-span-2" />
              <CardSkeleton />
            </div>
            <div className="grid gap-4 lg:grid-cols-3">
              <CardSkeleton className="lg:col-span-2" h="h-80" />
              <CardSkeleton h="h-80" />
            </div>
          </>
        )}

        {/* Refetch keeps the frame: hold the previous render at reduced opacity, no skeleton flash. */}
        {data && (
          <div className={cn("space-y-4 transition-opacity duration-300", loading && "opacity-60")}>
            {data.truncated && (
              <div role="status" className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-2 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200">
                There are more orders than the dashboard reads, so these totals cover only the newest 20,000 orders.
              </div>
            )}
            <KpiTiles data={data} loading={loading} />

            <div className="grid gap-4 lg:grid-cols-3">
              <Reveal index={4} className="lg:col-span-2">
                <OrdersPerDayCard data={data} />
              </Reveal>
              <Reveal index={5}>
                <AttentionCard data={data} className="h-full" />
              </Reveal>
            </div>

            <div className="grid gap-4 lg:grid-cols-3">
              <Reveal index={6} className="lg:col-span-2">
                <PipelineCard data={data} />
              </Reveal>
              <div className="flex flex-col gap-4">
                <Reveal index={7}>
                  <PaymentMixCard data={data} />
                </Reveal>
                <Reveal index={8}>
                  <CourierSplitCard data={data} />
                </Reveal>
              </div>
            </div>

            <Reveal index={9}>
              <SyncCard data={data} />
            </Reveal>
          </div>
        )}
      </div>
    </>
  );
}

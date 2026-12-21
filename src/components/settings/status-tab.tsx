"use client";
import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, CircleX, RefreshCw } from "lucide-react";
import { api } from "@/lib/fetcher";
import { redirectOn401 } from "@/components/orders/handle-auth";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import type { StatusResponse } from "@/app/api/settings/status/route";

export function StatusTab() {
  const [data, setData] = useState<StatusResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setData(await api<StatusResponse>("/api/settings/status"));
      setError(null);
    } catch (e) {
      if (!redirectOn401(e)) setError(e instanceof Error ? e.message : String(e));
    }
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Integrations</CardTitle>
        <CardDescription>
          Credentials are stored as server-side environment variables (hosting secrets) and are never sent to the browser — this page only shows whether they are set. An integration with missing credentials will fail with a clear error until they are set.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {error && <div className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</div>}
        {!data && !error && <Skeleton className="h-48 w-full" />}
        {data?.integrations.map((i) => (
          <div key={i.service} className="flex flex-wrap items-center gap-3 rounded-lg border p-3">
            <div className="w-28 font-medium">{i.label}</div>
            {i.configured ? (
              <Badge className="bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300">
                <CheckCircle2 /> Credentials configured
              </Badge>
            ) : (
              <Badge variant="destructive">
                <CircleX /> Not configured
              </Badge>
            )}
            {i.missing.length > 0 && (
              <span className="text-sm text-muted-foreground">
                Missing: {i.missing.map((m) => (
                  <code key={m} className="mr-1 rounded bg-muted px-1 py-0.5 text-xs">
                    {m}
                  </code>
                ))}
              </span>
            )}
          </div>
        ))}
        {data && (
          <div className="flex flex-wrap items-center gap-3 rounded-lg border p-3">
            <div className="w-28 font-medium">Cron secret</div>
            {data.cronSecretSet ? <Badge variant="secondary">CRON_SECRET set</Badge> : <Badge variant="destructive">CRON_SECRET missing</Badge>}
            {!data.cronSecretSet && <span className="text-sm text-muted-foreground">Scheduled syncs will be rejected until it is set.</span>}
          </div>
        )}
        <Button variant="outline" onClick={() => void load()}>
          <RefreshCw /> Re-check
        </Button>
      </CardContent>
    </Card>
  );
}

"use client";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { api } from "@/lib/fetcher";
import { useSession } from "@/components/app/session-provider";
import { handleAuthError, redirectOn401 } from "@/components/orders/handle-auth";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

type State = { on: boolean; ownerCodeSet: boolean };

export function LiveActionsCard() {
  const { can } = useSession();
  const canEdit = can("settings.edit");
  const [state, setState] = useState<State | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<State>("/api/settings/live-actions").then(setState, (e) => void redirectOn401(e));
  }, []);

  async function set(on: boolean) {
    setBusy(true);
    try {
      setState(await api<State>("/api/settings/live-actions", { method: "PUT", json: { on, code } }));
      setCode("");
    } catch (e) {
      if (!handleAuthError(e)) toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  if (!state) return null;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          Live actions <Badge variant={state.on ? "destructive" : "outline"}>{state.on ? "ON" : "OFF"}</Badge>
        </CardTitle>
        <CardDescription>
          {state.on
            ? "The OMS can change Shopify stock and orders, book couriers and write to GTECH."
            : "Nothing is sent to Shopify, PostEx or GTECH. Orders still arrive and stock can still be previewed."}
        </CardDescription>
      </CardHeader>
      {canEdit && (
        <CardContent className="flex flex-wrap items-center gap-2">
          {state.on ? (
            <Button variant="destructive" disabled={busy} onClick={() => set(false)}>
              Turn OFF
            </Button>
          ) : state.ownerCodeSet ? (
            <>
              <input type="password" autoComplete="off" placeholder="Owner code" value={code} onChange={(e) => setCode(e.target.value)} className="h-8 rounded-md border bg-background px-2 text-sm" />
              <Button disabled={busy || !code} onClick={() => set(true)}>
                Turn ON
              </Button>
            </>
          ) : (
            <span className="text-sm text-muted-foreground">Locked: no owner code has been set.</span>
          )}
        </CardContent>
      )}
    </Card>
  );
}

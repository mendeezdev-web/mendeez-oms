"use client";
import { useCallback, useEffect, useState } from "react";
import { Save } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/fetcher";
import { useSession } from "@/components/app/session-provider";
import { handleAuthError, redirectOn401, ROLE_DENIED } from "@/components/orders/handle-auth";
import { DEFAULT_POLICY, type Policy } from "@/lib/config";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

interface Option<V extends string> {
  value: V;
  title: string;
  desc: string;
}

function Choice<V extends string>({ name, value, options, defaultValue, onChange, disabled }: { name: string; value: V; options: Option<V>[]; defaultValue: V; onChange: (v: V) => void; disabled?: boolean }) {
  return (
    <div className="grid gap-2 md:grid-cols-2" role="radiogroup">
      {options.map((o) => (
        <label
          key={o.value}
          className={cn(
            "flex items-start gap-3 rounded-lg border p-3 text-sm transition-colors",
            disabled ? "cursor-default" : "cursor-pointer hover:bg-muted/50",
            value === o.value && "border-primary bg-primary/5 ring-1 ring-primary",
          )}
        >
          <input type="radio" className="mt-1 accent-[var(--primary)]" name={name} checked={value === o.value} disabled={disabled} onChange={() => onChange(o.value)} />
          <span className="space-y-1">
            <span className="flex items-center gap-2 font-medium">
              {o.title}
              {o.value === defaultValue && <Badge variant="outline">default</Badge>}
            </span>
            <span className="block text-muted-foreground">{o.desc}</span>
          </span>
        </label>
      ))}
    </div>
  );
}

export function PolicyTab() {
  const { can, loading: sessionLoading } = useSession();
  const canEdit = can("settings.edit");
  const viewOnly = !sessionLoading && !canEdit;
  const [saved, setSaved] = useState<Policy | null>(null);
  const [policy, setPolicy] = useState<Policy>(DEFAULT_POLICY);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const r = await api<{ policy: Policy }>("/api/settings/policy");
      setSaved(r.policy);
      setPolicy(r.policy);
    } catch (e) {
      if (!redirectOn401(e)) setError(e instanceof Error ? e.message : String(e));
    }
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  const dirty = saved !== null && JSON.stringify(saved) !== JSON.stringify(policy);

  async function save() {
    if (!canEdit) return void toast.error(ROLE_DENIED);
    setSaving(true);
    try {
      const r = await api<{ policy: Policy }>("/api/settings/policy", { method: "PUT", json: { policy } });
      setSaved(r.policy);
      setPolicy(r.policy);
      toast.success("Order policy saved. It applies to the next action taken on an order.");
    } catch (e) {
      if (!handleAuthError(e)) toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  }

  if (saved === null && !error) return <Skeleton className="h-96 w-full" />;

  return (
    <div className="space-y-4">
      {error && <div className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</div>}
      {viewOnly && (
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Badge variant="outline">View only</Badge> Your role can read these settings but not change them.
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle>1. Approval stage</CardTitle>
          <CardDescription>Booked orders wait in the Approval tab before they are dispatched. How should that work?</CardDescription>
        </CardHeader>
        <CardContent>
          <Choice
            name="approval"
            disabled={!canEdit}
            value={policy.approvalPerOrder ? "each" : "holding"}
            defaultValue={DEFAULT_POLICY.approvalPerOrder ? "each" : "holding"}
            onChange={(v) => setPolicy((p) => ({ ...p, approvalPerOrder: v === "each" }))}
            options={[
              { value: "each", title: "Approve each order", desc: "The team clicks Approve on every order (or selects several and approves in bulk). Nothing is dispatched until someone clicks." },
              { value: "holding", title: "Holding area", desc: "Approval is only a holding area before dispatch. Orders are expected to be moved in bulk — no per-order review is needed." },
            ]}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>2. Stock check when approving a Pending order</CardTitle>
          <CardDescription>Which GTECH stock decides whether an order is “in stock” (Confirmed) or goes to Inv Issue?</CardDescription>
        </CardHeader>
        <CardContent>
          <Choice
            name="scope"
            disabled={!canEdit}
            value={policy.stockCheckScope}
            defaultValue={DEFAULT_POLICY.stockCheckScope}
            onChange={(v) => setPolicy((p) => ({ ...p, stockCheckScope: v }))}
            options={[
              { value: "all", title: "All active locations", desc: "Add up stock across every active location, because any outlet can fulfil an online order. Matches how the inventory sync counts stock." },
              { value: "ecommerce", title: "E-Commerce location only", desc: "Only stock sitting at the E-Commerce location counts. Stricter: an item stocked only in an outlet shows as out of stock." },
            ]}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>3. Completing the order in GTECH</CardTitle>
          <CardDescription>“Complete order” is the GTECH step that actually deducts stock. When should we call it?</CardDescription>
        </CardHeader>
        <CardContent>
          <Choice
            name="complete"
            disabled={!canEdit}
            value={policy.gtechCompleteAt}
            defaultValue={DEFAULT_POLICY.gtechCompleteAt}
            onChange={(v) => setPolicy((p) => ({ ...p, gtechCompleteAt: v }))}
            options={[
              { value: "delivery", title: "At delivery", desc: "Stock stays on hold from dispatch and is deducted only when the courier confirms delivery. Returned parcels never deduct stock." },
              { value: "dispatch", title: "At dispatch", desc: "Stock is deducted as soon as the parcel is dispatched. If it comes back, stock has to be restored in GTECH." },
            ]}
          />
        </CardContent>
      </Card>

      {canEdit && (
        <div className="flex items-center gap-2">
          <Button onClick={save} disabled={!dirty || saving}>
            <Save /> {saving ? "Saving…" : "Save policy"}
          </Button>
          {dirty && (
            <Button variant="ghost" onClick={() => saved && setPolicy(saved)}>
              Discard changes
            </Button>
          )}
          <Button variant="ghost" onClick={() => setPolicy(DEFAULT_POLICY)}>
            Reset to defaults
          </Button>
        </div>
      )}
    </div>
  );
}

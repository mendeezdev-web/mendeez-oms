"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Plus, Save, Trash2, Undo2 } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/fetcher";
import { useSession } from "@/components/app/session-provider";
import { handleAuthError, redirectOn401, ROLE_DENIED } from "@/components/orders/handle-auth";
import { ECOMMERCE_LOCATION_CODE, type GtechLocation } from "@/lib/config";
import { validateLocations } from "@/app/api/settings/locations/validate";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export function LocationsTab() {
  const { can, loading: sessionLoading } = useSession();
  const canEdit = can("settings.edit");
  const viewOnly = !sessionLoading && !canEdit;
  const [saved, setSaved] = useState<GtechLocation[] | null>(null);
  const [rows, setRows] = useState<GtechLocation[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const r = await api<{ locations: GtechLocation[] }>("/api/settings/locations");
      setSaved(r.locations);
      setRows(r.locations.map((l) => ({ ...l })));
      setError(null);
    } catch (e) {
      if (!redirectOn401(e)) setError(e instanceof Error ? e.message : String(e));
    }
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  const dirty = useMemo(() => saved !== null && JSON.stringify(saved) !== JSON.stringify(rows), [saved, rows]);
  const validation = useMemo(() => validateLocations(rows), [rows]);
  const problem = typeof validation === "string" ? validation : null;
  const activeCount = rows.filter((r) => r.active).length;
  const hasEcom = rows.some((r) => r.code.trim() === ECOMMERCE_LOCATION_CODE);

  const patch = (i: number, p: Partial<GtechLocation>) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...p } : r)));

  async function save() {
    if (!canEdit) return toast.error(ROLE_DENIED);
    if (typeof validation === "string") return toast.error(validation);
    setSaving(true);
    try {
      const r = await api<{ locations: GtechLocation[] }>("/api/settings/locations", { method: "PUT", json: { locations: validation } });
      setSaved(r.locations);
      setRows(r.locations.map((l) => ({ ...l })));
      toast.success("Locations saved. The next sync will use this list.");
    } catch (e) {
      if (!handleAuthError(e)) toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          GTECH locations
          {viewOnly && <Badge variant="outline">View only</Badge>}
        </CardTitle>
        <CardDescription>
          The inventory sync adds up stock across all <b>active</b> locations (then subtracts the 1-unit buffer). Untick <i>Active</i> when an outlet closes, or add a row when one opens.
          The <b>E-Commerce</b> location (code <code>{ECOMMERCE_LOCATION_CODE}</code>) is where online orders are held in GTECH — keep it in the list.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {error && <div className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</div>}
        {saved === null && !error ? (
          <Skeleton className="h-64 w-full" />
        ) : (
          <>
            <div className="rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Name</TableHead>
                    <TableHead className="w-56">GTECH code (11 digits)</TableHead>
                    <TableHead className="w-24 text-center">Active</TableHead>
                    {canEdit && <TableHead className="w-12" />}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map((r, i) => {
                    const code = r.code.trim();
                    const bad = !/^\d{11}$/.test(code) || rows.some((o, j) => j !== i && o.code.trim() === code);
                    return (
                      <TableRow key={i} className={r.active ? "" : "opacity-60"}>
                        <TableCell>
                          <div className="flex items-center gap-2">
                            <Input value={r.name} placeholder="Location name" readOnly={!canEdit} onChange={(e) => patch(i, { name: e.target.value })} aria-invalid={!r.name.trim()} />
                            {code === ECOMMERCE_LOCATION_CODE && <Badge variant="secondary">online orders</Badge>}
                          </div>
                        </TableCell>
                        <TableCell>
                          <Input
                            className="font-mono"
                            inputMode="numeric"
                            maxLength={11}
                            value={r.code}
                            readOnly={!canEdit}
                            placeholder="00100010000"
                            aria-invalid={bad}
                            onChange={(e) => patch(i, { code: e.target.value.replace(/\D/g, "").slice(0, 11) })}
                          />
                        </TableCell>
                        <TableCell className="text-center">
                          <Checkbox checked={r.active} disabled={!canEdit} onCheckedChange={(v) => patch(i, { active: !!v })} aria-label={`${r.name} active`} />
                        </TableCell>
                        {canEdit && (
                          <TableCell>
                            <Button variant="ghost" size="icon-sm" onClick={() => setRows((rs) => rs.filter((_, j) => j !== i))} aria-label={`Remove ${r.name || "row"}`}>
                              <Trash2 />
                            </Button>
                          </TableCell>
                        )}
                      </TableRow>
                    );
                  })}
                  {rows.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={canEdit ? 4 : 3} className="py-8 text-center text-muted-foreground">
                        No locations. Add at least one.
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {canEdit && (
                <Button variant="outline" onClick={() => setRows((rs) => [...rs, { name: "", code: "", active: true }])}>
                  <Plus /> Add location
                </Button>
              )}
              <span className="text-sm text-muted-foreground">
                {activeCount} of {rows.length} active
              </span>
              {canEdit && (
                <div className="ml-auto flex items-center gap-2">
                  {dirty && (
                    <Button variant="ghost" onClick={() => setRows((saved ?? []).map((l) => ({ ...l })))}>
                      <Undo2 /> Discard changes
                    </Button>
                  )}
                  <Button onClick={save} disabled={!dirty || saving || !!problem}>
                    <Save /> {saving ? "Saving…" : "Save locations"}
                  </Button>
                </div>
              )}
            </div>
            {canEdit && dirty && problem && <p className="text-sm text-destructive">{problem}</p>}
            {!hasEcom && <p className="text-sm text-amber-700 dark:text-amber-400">Warning: no row has the E-Commerce code {ECOMMERCE_LOCATION_CODE}. Online orders are held at that location in GTECH.</p>}
          </>
        )}
      </CardContent>
    </Card>
  );
}

"use client";

import { useState } from "react";
import { AlertTriangle, Loader2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { COURIER_LABELS, type CourierId, type Order, type OrderAction } from "@/lib/types";
import { useCan } from "./handle-auth";
import { actionApplies, bulkActionsForTab, permittedDefs, type Tab } from "./stage-actions";

const COURIER_ITEMS = (Object.keys(COURIER_LABELS) as CourierId[]).map((c) => ({ value: c, label: COURIER_LABELS[c] }));

/** Stage-specific bulk action bar, floating at the bottom of the viewport; rendered only while rows are selected. */
export function ActionBar({
  tab,
  selected,
  working,
  onRun,
  onCancel,
  onPrint,
  onClear,
}: {
  tab: Tab;
  selected: Order[];
  working: boolean;
  onRun: (action: OrderAction, ids: string[], courier?: CourierId) => void;
  onCancel: (ids: string[]) => void;
  onPrint: (ids: string[]) => void;
  onClear: () => void;
}) {
  const [courier, setCourier] = useState<CourierId | null>(null);
  const can = useCan();
  const defs = permittedDefs(bulkActionsForTab(tab), can);
  const noCity = selected.filter((o) => !o.city).length;
  if (defs.length === 0) return null; // nothing this role can do on this tab: no empty bar

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-4 z-30 flex justify-center px-4 md:left-56">
    <div
      role="toolbar"
      aria-label="Bulk actions"
      className="pointer-events-auto flex max-w-full flex-wrap items-center gap-2 rounded-xl border bg-popover px-3 py-2 text-popover-foreground shadow-lg ring-1 ring-foreground/5 animate-in duration-200 fade-in-0 slide-in-from-bottom-4 motion-reduce:animate-none"
    >
      <span className="text-sm font-medium tabular-nums" aria-live="polite">
        {selected.length} selected
      </span>
      <Button variant="ghost" size="xs" onClick={onClear} aria-label="Clear selection (Esc)">
        <X /> Clear
      </Button>
      <div className="mx-1 hidden h-5 w-px bg-border sm:block" />
      {working && <Loader2 className="size-4 animate-spin text-muted-foreground" />}
      {defs.map((def) => {
        const ids = selected.filter((o) => actionApplies(def.key, o.stage)).map((o) => o.id);
        const partial = ids.length !== selected.length;
        const Icon = def.icon;
        const label = partial ? `${def.label} (${ids.length})` : def.label;

        if (def.needsCourier) {
          return (
            <div key={def.key} className="flex items-center gap-2">
              <Select value={courier} onValueChange={(v) => setCourier(v as CourierId | null)} items={COURIER_ITEMS}>
                <SelectTrigger size="sm" className="w-32 bg-background">
                  <SelectValue placeholder="Select courier" />
                </SelectTrigger>
                <SelectContent alignItemWithTrigger={false}>
                  {COURIER_ITEMS.map((c) => (
                    <SelectItem key={c.value} value={c.value}>
                      {c.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button
                size="sm"
                disabled={working || !courier || ids.length === 0}
                onClick={() => courier && onRun("book", ids, courier)}
              >
                <Icon /> {label}
              </Button>
            </div>
          );
        }

        return (
          <Button
            key={def.key}
            size="sm"
            variant={def.destructive ? "destructive" : def.key === "print" ? "outline" : "default"}
            disabled={working || ids.length === 0}
            onClick={() => {
              if (def.key === "cancel") onCancel(ids);
              else if (def.key === "print") onPrint(ids);
              else onRun(def.key, ids);
            }}
          >
            <Icon /> {label}
          </Button>
        );
      })}
      {tab === "courier_booking" && noCity > 0 && defs.some((d) => d.key === "book") && (
        <span className="flex items-center gap-1 text-xs text-amber-700 dark:text-amber-300">
          <AlertTriangle className="size-3.5" /> {noCity} selected order{noCity === 1 ? " has" : "s have"} no city — booking
          will fail for {noCity === 1 ? "it" : "them"}.
        </span>
      )}
    </div>
    </div>
  );
}

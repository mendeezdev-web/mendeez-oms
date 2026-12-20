"use client";

import { Keyboard, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverDescription, PopoverHeader, PopoverTitle, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import type { Density } from "./orders-table";
import { EXCLUSIVE, QUICK_FILTERS, type QuickFilterKey } from "./quick-filters";

const DENSITIES: { value: Density; label: string }[] = [
  { value: "comfortable", label: "Comfortable" },
  { value: "compact", label: "Compact" },
];

/** Segmented control: Comfortable / Compact table density. */
export function DensityToggle({ value, onChange }: { value: Density; onChange: (d: Density) => void }) {
  return (
    <div role="radiogroup" aria-label="Table density" className="inline-flex h-8 items-center rounded-lg bg-muted p-0.5 text-xs font-medium">
      {DENSITIES.map((d) => (
        <button
          key={d.value}
          type="button"
          role="radio"
          aria-checked={value === d.value}
          onClick={() => onChange(d.value)}
          className={cn(
            "h-full rounded-md px-2.5 text-muted-foreground transition-colors duration-150 outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 motion-reduce:transition-none",
            value === d.value && "bg-background text-foreground shadow-sm dark:bg-input/40",
          )}
        >
          {d.label}
        </button>
      ))}
    </div>
  );
}

/** Toggleable quick-filter chips (AND-combined) with a clear-all. */
export function QuickFilterChips({
  active,
  onChange,
}: {
  active: readonly QuickFilterKey[];
  onChange: (next: QuickFilterKey[]) => void;
}) {
  function toggle(key: QuickFilterKey) {
    if (active.includes(key)) return onChange(active.filter((k) => k !== key));
    const opposite = EXCLUSIVE[key];
    onChange([...active.filter((k) => k !== opposite), key]);
  }
  return (
    <div role="group" aria-label="Quick filters" className="flex flex-wrap items-center gap-1.5">
      <span className="mr-1 text-xs font-medium text-muted-foreground">Quick filters</span>
      {QUICK_FILTERS.map((f) => {
        const on = active.includes(f.key);
        return (
          <button
            key={f.key}
            type="button"
            aria-pressed={on}
            title={"hint" in f ? f.hint : undefined}
            onClick={() => toggle(f.key)}
            className={cn(
              "inline-flex h-6 items-center rounded-full border px-2.5 text-xs font-medium transition-colors duration-150 outline-none focus-visible:ring-3 focus-visible:ring-ring/50 motion-reduce:transition-none",
              on
                ? "border-primary bg-primary text-primary-foreground"
                : "border-border bg-background text-muted-foreground hover:bg-muted hover:text-foreground",
            )}
          >
            {f.label}
          </button>
        );
      })}
      {active.length > 0 && (
        <Button variant="ghost" size="xs" onClick={() => onChange([])} aria-label="Clear all quick filters">
          <X /> Clear filters
        </Button>
      )}
    </div>
  );
}

const SHORTCUTS: [string, string][] = [
  ["j / k", "Focus next / previous row"],
  ["x", "Select / unselect focused row"],
  ["Enter", "Open preview for focused row"],
  ["a", "Run the tab's main action on selected rows"],
  ["[  /  ]", "Previous / next tab"],
  ["/", "Focus search"],
  ["Esc", "Clear selection / close"],
  ["↑ ↓  or  p n", "Previous / next order in the preview"],
  ["?", "Show this help"],
];

export function ShortcutsHelp({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger render={<Button variant="outline" size="icon" aria-label="Keyboard shortcuts (?)" title="Keyboard shortcuts (?)" />}>
        <Keyboard />
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80">
        <PopoverHeader>
          <PopoverTitle>Keyboard shortcuts</PopoverTitle>
          <PopoverDescription>Shortcuts pause while you type or a dialog is open.</PopoverDescription>
        </PopoverHeader>
        <dl className="grid grid-cols-[auto_1fr] items-center gap-x-3 gap-y-1.5">
          {SHORTCUTS.map(([keys, what]) => (
            <div key={keys} className="contents">
              <dt>
                <kbd className="rounded border bg-muted px-1.5 py-0.5 font-mono text-[11px] whitespace-nowrap">{keys}</kbd>
              </dt>
              <dd className="text-xs text-muted-foreground">{what}</dd>
            </div>
          ))}
        </dl>
      </PopoverContent>
    </Popover>
  );
}

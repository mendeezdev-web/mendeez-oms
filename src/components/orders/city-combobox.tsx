"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, ChevronsUpDown, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { api } from "@/lib/fetcher";
import { cn } from "@/lib/utils";
import { errMsg } from "./format";
import { redirectOn401 } from "./handle-auth";

let cityCache: string[] | null = null;
let cityInflight: Promise<string[]> | null = null;

function loadCities(): Promise<string[]> {
  if (cityCache) return Promise.resolve(cityCache);
  if (!cityInflight) {
    cityInflight = api<{ cities: string[] }>("/api/couriers/cities")
      .then((r) => {
        cityCache = [...new Set(r.cities)].sort((a, b) => a.localeCompare(b));
        return cityCache;
      })
      .finally(() => {
        cityInflight = null;
      });
  }
  return cityInflight;
}

function CityList({ value, onPick }: { value: string; onPick: (city: string) => void }) {
  const [cities, setCities] = useState<string[] | null>(cityCache);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (cityCache) return;
    let alive = true;
    loadCities().then(
      (c) => alive && setCities(c),
      (e) => {
        if (!alive || redirectOn401(e)) return;
        setError(errMsg(e));
      },
    );
    return () => {
      alive = false;
    };
  }, [attempt]);

  function retry() {
    setError(null);
    setAttempt((n) => n + 1);
  }

  if (error)
    return (
      <div className="space-y-2 p-3 text-sm">
        <p className="text-destructive">Could not load the courier city list: {error}</p>
        <Button size="sm" variant="outline" onClick={retry}>
          Retry
        </Button>
      </div>
    );
  if (!cities)
    return (
      <div className="flex items-center gap-2 p-3 text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin" /> Loading cities…
      </div>
    );
  return (
    <Command>
      <CommandInput placeholder="Search city…" />
      <CommandList>
        <CommandEmpty>No matching city in the courier list.</CommandEmpty>
        <CommandGroup>
          {cities.map((c) => (
            <CommandItem
              key={c}
              value={c}
              data-checked={c === value}
              onSelect={() => onPick(c)}
            >
              {c}
            </CommandItem>
          ))}
        </CommandGroup>
      </CommandList>
    </Command>
  );
}

/** Searchable dropdown of the exact courier city list. */
export function CityCombobox({
  value,
  onChange,
  disabled,
  compact,
  className,
}: {
  value: string;
  onChange: (city: string) => Promise<void> | void;
  disabled?: boolean;
  compact?: boolean;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const missing = !value;

  async function pick(city: string) {
    setOpen(false);
    if (city === value) return;
    setSaving(true);
    try {
      await onChange(city);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button
            variant="outline"
            size={compact ? "sm" : "default"}
            disabled={disabled || saving}
            role="combobox"
            aria-expanded={open}
            className={cn(
              "justify-between font-normal",
              compact ? "h-7 max-w-44 gap-1 px-2" : "w-full",
              missing && "border-amber-400 bg-amber-50 text-amber-900 hover:bg-amber-100 dark:border-amber-500/50 dark:bg-amber-500/10 dark:text-amber-200",
              className,
            )}
          />
        }
      >
        <span className="flex min-w-0 items-center gap-1.5">
          {missing && <AlertTriangle className="size-3.5 shrink-0" />}
          <span className="truncate">{value || "Select city"}</span>
        </span>
        {saving ? <Loader2 className="size-3.5 animate-spin" /> : <ChevronsUpDown className="size-3.5 opacity-50" />}
      </PopoverTrigger>
      <PopoverContent align="start" className="w-64 gap-0 p-0">
        <CityList value={value} onPick={pick} />
      </PopoverContent>
    </Popover>
  );
}

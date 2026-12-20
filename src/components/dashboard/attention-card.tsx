"use client";

import Link from "next/link";
import { CheckCircle2, ChevronRight } from "lucide-react";
import { useCan } from "@/components/orders/handle-auth";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { DashboardData } from "@/lib/dashboard/types";
import { cn } from "@/lib/utils";
import { attentionItems, permissionForHref } from "./attention-items";
import { fmtInt } from "./format";
import { SEVERITY, StatusPill, statusInk, statusWash } from "./status";

export function AttentionCard({ data, className }: { data: DashboardData; className?: string }) {
  const can = useCan();
  const items = attentionItems(data);
  const total = items.reduce((s, i) => s + i.count, 0);
  return (
    <Card className={className}>
      <CardHeader>
        <CardTitle className="text-base">Needs attention</CardTitle>
        <CardDescription>{total === 0 ? "Nothing is stuck right now" : `${fmtInt(total)} item${total === 1 ? "" : "s"} to look at, worst first`}</CardDescription>
      </CardHeader>
      <CardContent>
        <ul className="divide-y">
          {items.map((it) => {
            const sev = it.count > 0 ? it.severity : "good";
            const Icon = it.count > 0 ? it.Icon : CheckCircle2;
            const needs = permissionForHref(it.href);
            const linked = !needs || can(needs);
            const rowClass = "-mx-2 flex items-center gap-3 rounded-lg px-2 py-2.5";
            const content = (
              <>
                <span className="grid size-8 shrink-0 place-items-center rounded-lg" style={{ background: statusWash(sev) }}>
                  <Icon className="size-4" style={{ color: statusInk(sev) }} aria-hidden />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium">{it.label}</span>
                  <span className="block truncate text-xs text-muted-foreground">{it.hint}</span>
                </span>
                <span className="flex shrink-0 flex-col items-end gap-1">
                  <span className={cn("text-lg leading-none font-semibold", it.count === 0 && "text-muted-foreground")}>{fmtInt(it.count)}</span>
                  <StatusPill severity={sev} label={it.count > 0 ? SEVERITY[it.severity].label : "Clear"} />
                </span>
              </>
            );
            return (
              <li key={it.key}>
                {linked ? (
                  <Link href={it.href} className={cn(rowClass, "group transition-colors outline-none hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring/50")}>
                    {content}
                    <ChevronRight className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" aria-hidden />
                  </Link>
                ) : (
                  <div className={rowClass}>
                    {content}
                    <span className="size-4 shrink-0" aria-hidden />
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </CardContent>
    </Card>
  );
}

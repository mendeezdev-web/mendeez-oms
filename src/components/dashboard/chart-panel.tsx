"use client";

import Link from "next/link";
import { useState } from "react";
import { BarChart3, Table2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ChartCard } from "@/components/charts/chart-card";
import { useCan } from "@/components/orders/handle-auth";
import { cn } from "@/lib/utils";
import { permissionForHref } from "./attention-items";

export interface TableColumn {
  label: string;
  align?: "left" | "right";
}
export interface TableRowData {
  key: string;
  /** one cell per column; strings render as text, or provide { text, href } to link */
  cells: (string | { text: string; href: string })[];
}

/** ChartCard + a "View as table" toggle that swaps the chart for a table of the same data (accessibility twin). */
export function ChartPanel({
  title,
  description,
  columns,
  rows,
  actions,
  footer,
  className,
  bodyClassName,
  children,
}: {
  title: string;
  description?: string;
  columns: TableColumn[];
  rows: TableRowData[];
  /** extra controls shown next to the table toggle (e.g. metric selector) */
  actions?: React.ReactNode;
  footer?: React.ReactNode;
  className?: string;
  bodyClassName?: string;
  children: React.ReactNode;
}) {
  const [asTable, setAsTable] = useState(false);
  const can = useCan();
  return (
    <ChartCard
      title={title}
      description={description}
      className={className}
      action={
        <div className="flex shrink-0 items-center gap-2">
          {!asTable && actions}
          <Button
            variant="ghost"
            size="xs"
            aria-pressed={asTable}
            onClick={() => setAsTable((v) => !v)}
            title={asTable ? "Show the chart" : "View the same data as a table"}
          >
            {asTable ? <BarChart3 /> : <Table2 />}
            {asTable ? "View chart" : "View as table"}
          </Button>
        </div>
      }
    >
      <div className={cn(bodyClassName)}>
        {asTable ? (
          <div className="max-h-72 overflow-auto rounded-md ring-1 ring-foreground/10">
            <Table>
              <TableHeader>
                <TableRow>
                  {columns.map((c) => (
                    <TableHead key={c.label} className={cn(c.align === "right" && "text-right")}>
                      {c.label}
                    </TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((r) => (
                  <TableRow key={r.key}>
                    {r.cells.map((cell, i) => (
                      <TableCell key={i} className={cn(columns[i]?.align === "right" && "text-right tabular-nums")}>
                        {typeof cell === "string" ? cell : (() => {
                          const needs = permissionForHref(cell.href);
                          return !needs || can(needs) ? (
                            <Link href={cell.href} className="underline-offset-4 hover:underline">
                              {cell.text}
                            </Link>
                          ) : (
                            cell.text
                          );
                        })()}
                      </TableCell>
                    ))}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        ) : (
          children
        )}
        {footer}
      </div>
    </ChartCard>
  );
}

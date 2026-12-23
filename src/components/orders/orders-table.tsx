"use client";

import { AlertCircle, AlertTriangle, Eye, Inbox, Loader2, MessageSquare, MoreHorizontal, RefreshCw, SearchX } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { STAGE_STYLES } from "@/lib/stage-colors";
import { COURIER_LABELS, type CourierId, type Order } from "@/lib/types";
import { cn } from "@/lib/utils";
import { CityCombobox } from "./city-combobox";
import { CommentButton } from "./comment-dialog";
import { fmtDate, fmtTime, money, totalQty } from "./format";
import { StageBadge } from "./stage-badge";
import type { RowHighlight } from "./use-orders";
import { useCan } from "./handle-auth";
import { actionsForStage, EDITABLE_STAGES, EMPTY_COPY, permittedDefs, type ActionDef, type Tab } from "./stage-actions";

export type Density = "comfortable" | "compact";
import { TrackingHover } from "./tracking-hover";

export interface OrdersTableProps {
  orders: Order[];
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  tab: Tab;
  search: string;
  /** True when quick-filter chips are active (changes the empty-state copy). */
  filtered?: boolean;
  density: Density;
  /** Row highlighted by the keyboard (j/k). */
  focusedId: string | null;
  page: number;
  onFirstPage: () => void;
  selected: ReadonlySet<string>;
  onSelectedChange: (ids: Set<string>) => void;
  busyIds: ReadonlySet<string>;
  onPreview: (id: string) => void;
  onComment: (o: Order) => void;
  onTracking: (o: Order) => void;
  onCityChange: (o: Order, city: string) => Promise<void>;
  onRowAction: (def: ActionDef, o: Order, courier?: CourierId) => void;
  /** Rows that just arrived through a live refresh (brief background highlight). */
  highlight?: RowHighlight | null;
  /** True when the user has at least one bulk action on this tab (selection checkboxes are hidden otherwise). */
  selectable: boolean;
}

export function OrdersTable(props: OrdersTableProps) {
  const { orders, loading, error, tab, selected, onSelectedChange, selectable } = props;
  const showStage = tab === "all";
  const colCount = (showStage ? 11 : 10) - (selectable ? 0 : 1);

  const allSelected = orders.length > 0 && orders.every((o) => selected.has(o.id));
  const someSelected = !allSelected && orders.some((o) => selected.has(o.id));

  function toggleAll(checked: boolean) {
    onSelectedChange(checked ? new Set(orders.map((o) => o.id)) : new Set());
  }
  function toggleOne(id: string, checked: boolean) {
    const next = new Set(selected);
    if (checked) next.add(id);
    else next.delete(id);
    onSelectedChange(next);
  }

  const head = cn(
    "sticky top-0 z-10 bg-muted/95 text-xs font-medium tracking-wide text-muted-foreground uppercase backdrop-blur",
    props.density === "compact" && "h-8",
  );

  return (
    <div className="max-h-[calc(100vh-20rem)] min-h-72 overflow-auto rounded-lg border bg-background shadow-xs">
      <table data-slot="table" className={cn("w-full caption-bottom", props.density === "compact" ? "text-xs" : "text-sm")}>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            {selectable && (
              <TableHead className={cn(head, "w-10 pl-3")}>
                <Checkbox
                  aria-label="Select all"
                  checked={allSelected}
                  indeterminate={someSelected}
                  disabled={orders.length === 0}
                  onCheckedChange={(c) => toggleAll(c === true)}
                />
              </TableHead>
            )}
            <TableHead className={cn(head, !selectable && "pl-4")}>Order</TableHead>
            <TableHead className={head}>Date</TableHead>
            <TableHead className={head}>Customer</TableHead>
            <TableHead className={head}>City</TableHead>
            <TableHead className={head}>Items</TableHead>
            <TableHead className={cn(head, "text-right")}>Total</TableHead>
            <TableHead className={head}>Payment</TableHead>
            <TableHead className={head}>Courier / Tracking</TableHead>
            {showStage && <TableHead className={head}>Stage</TableHead>}
            <TableHead className={cn(head, "w-24 pr-3 text-right")}>Actions</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody key={`${tab}|${props.search}|${props.filtered}`} className="animate-in duration-150 fade-in-0 motion-reduce:animate-none">
          {loading && Array.from({ length: 8 }).map((_, i) => <SkeletonRow key={i} cols={colCount} />)}
          {!loading && error && (
            <TableRow className="hover:bg-transparent">
              <TableCell colSpan={colCount} className="py-16">
                <StateBox
                  icon={<AlertCircle className="size-8 text-destructive" />}
                  title="Couldn't load orders"
                  text={error}
                  action={
                    <Button variant="outline" size="sm" onClick={props.onRetry}>
                      <RefreshCw /> Try again
                    </Button>
                  }
                />
              </TableCell>
            </TableRow>
          )}
          {!loading && !error && orders.length === 0 && (
            <TableRow className="hover:bg-transparent">
              <TableCell colSpan={colCount} className="py-16">
                {props.search ? (
                  <StateBox
                    icon={<SearchX className="size-8 text-muted-foreground" />}
                    title="No orders match your search"
                    text={`Nothing found for “${props.search}”. Try an order number, customer, phone or tracking number.`}
                  />
                ) : props.filtered ? (
                  <StateBox
                    icon={<SearchX className="size-8 text-muted-foreground" />}
                    title="No orders match these filters"
                    text="Try removing a quick filter or switching to another tab."
                  />
                ) : props.page > 1 ? (
                  <StateBox
                    icon={<Inbox className="size-8 text-muted-foreground" />}
                    title="No orders on this page"
                    text="The list has shrunk since you opened this page."
                    action={
                      <Button variant="outline" size="sm" onClick={props.onFirstPage}>
                        Back to first page
                      </Button>
                    }
                  />
                ) : (
                  <StateBox
                    icon={<Inbox className="size-8 text-muted-foreground" />}
                    title={EMPTY_COPY[tab].title}
                    text={EMPTY_COPY[tab].text}
                  />
                )}
              </TableCell>
            </TableRow>
          )}
          {!loading &&
            !error &&
            orders.map((o) => (
              <OrderRow
                key={o.id}
                order={o}
                showStage={showStage}
                checked={selected.has(o.id)}
                busy={props.busyIds.has(o.id)}
                onCheck={(c) => toggleOne(o.id, c)}
                {...props}
              />
            ))}
        </TableBody>
      </table>
    </div>
  );
}

function StateBox({ icon, title, text, action }: { icon: React.ReactNode; title: string; text: string; action?: React.ReactNode }) {
  return (
    <div className="mx-auto flex max-w-sm flex-col items-center gap-2 text-center whitespace-normal">
      {icon}
      <div className="font-medium">{title}</div>
      <p className="text-sm text-muted-foreground">{text}</p>
      {action}
    </div>
  );
}

function SkeletonRow({ cols }: { cols: number }) {
  return (
    <TableRow className="hover:bg-transparent">
      {Array.from({ length: cols }).map((_, i) => (
        <TableCell key={i} className={i === 0 ? "pl-3" : undefined}>
          <Skeleton className={cn("h-4", i === 0 ? "w-4" : i === 3 ? "w-32" : "w-20")} />
        </TableCell>
      ))}
    </TableRow>
  );
}

/** Shows what the customer typed in Shopify, so the team knows which city to pick. */
function MissingCity({ typed }: { typed?: string }) {
  return (
    <Badge variant="outline" title={typed} className="max-w-56 border-amber-400 text-amber-800 dark:border-amber-500/60 dark:text-amber-300">
      <AlertTriangle />
      <span dir="auto" className="truncate">{typed ? `Shopify: ${typed}` : "No city"}</span>
    </Badge>
  );
}

function OrderRow({
  order: o,
  showStage,
  checked,
  busy,
  density,
  focusedId,
  highlight,
  onCheck,
  onPreview,
  onComment,
  onTracking,
  onCityChange,
  onRowAction,
  selectable,
}: OrdersTableProps & {
  order: Order;
  showStage: boolean;
  checked: boolean;
  busy: boolean;
  onCheck: (c: boolean) => void;
}) {
  const can = useCan();
  const canComment = can("orders.comment");
  const editable = EDITABLE_STAGES.includes(o.stage) && can("orders.edit");
  const defs = permittedDefs(actionsForStage(o.stage), can);
  const primary = defs.find((d) => !d.destructive && !d.needsCourier && d.key !== "print");
  const menuDefs = defs.filter((d) => d !== primary);
  const outOfStock = o.items.some((i) => i.inStock === false);
  const missingCity = !o.city;
  const compact = density === "compact";
  const focused = focusedId === o.id;
  const fresh = highlight?.ids.has(o.id) ?? false;
  const cell = compact ? "px-2 py-1" : "px-2 py-2.5";

  return (
    <TableRow
      data-state={checked ? "selected" : undefined}
      data-order-id={o.id}
      data-focused={focused ? "true" : undefined}
      aria-current={focused ? "true" : undefined}
      className={cn(
        "scroll-mt-10 transition-colors duration-150 motion-reduce:transition-none",
        busy && "pointer-events-none opacity-60",
        missingCity && !checked && "bg-amber-50/80 hover:bg-amber-100/70 dark:bg-amber-500/10 dark:hover:bg-amber-500/15",
        focused && "outline-2 -outline-offset-2 outline-ring",
        // New-row flash: solid while "on", then a ~1.6s fade back to normal (no motion when reduced motion is requested).
        fresh && highlight?.phase === "on" && "bg-emerald-100 hover:bg-emerald-100 dark:bg-emerald-500/20 dark:hover:bg-emerald-500/20",
        fresh && highlight?.phase === "fade" && "duration-[1600ms] ease-out motion-reduce:duration-0",
      )}
    >
      {selectable && (
        <TableCell className={cn(cell, "relative w-10 pl-4")}>
          <span aria-hidden className={cn("absolute inset-y-0 left-0 w-[3px]", STAGE_STYLES[o.stage].dot)} />
          <Checkbox aria-label={`Select order ${o.id}`} checked={checked} onCheckedChange={(c) => onCheck(c === true)} />
        </TableCell>
      )}

      <TableCell className={cn(cell, !selectable && "relative pl-4")}>
        {!selectable && <span aria-hidden className={cn("absolute inset-y-0 left-0 w-[3px]", STAGE_STYLES[o.stage].dot)} />}
        <div className="flex flex-col items-start gap-1">
          <button
            type="button"
            onClick={() => onPreview(o.id)}
            className="flex items-center gap-1 rounded font-medium underline-offset-2 hover:underline focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
          >
            #{o.id}
            {busy && <Loader2 className="size-3 animate-spin" />}
          </button>
          {o.lastError && (
            <Tooltip>
              <TooltipTrigger render={<Badge variant="destructive" className="max-w-40 cursor-default" />}>
                <AlertCircle /> <span className="truncate">Error</span>
              </TooltipTrigger>
              <TooltipContent className="max-w-sm whitespace-pre-wrap">{o.lastError}</TooltipContent>
            </Tooltip>
          )}
        </div>
      </TableCell>

      <TableCell className={cell}>
        <div>{fmtDate(o.createdAt)}</div>
        {!compact && <div className="text-xs text-muted-foreground">{fmtTime(o.createdAt)}</div>}
      </TableCell>

      <TableCell className={cell}>
        <div className="max-w-44 truncate font-medium">{o.customerName || "—"}</div>
        {(!compact || !o.phone) && (
          <div className={cn("text-xs tabular-nums", o.phone ? "text-muted-foreground" : "text-amber-700 dark:text-amber-300")}>
            {o.phone || "No phone"}
          </div>
        )}
      </TableCell>

      <TableCell className={cell}>
        {editable ? (
          <div className="flex items-center gap-1.5">
            <CityCombobox compact value={o.city} onChange={(c) => onCityChange(o, c)} />
            {missingCity && <MissingCity typed={o.shopifyCity} />}
          </div>
        ) : o.city ? (
          <span>{o.city}</span>
        ) : (
          <MissingCity typed={o.shopifyCity} />
        )}
      </TableCell>

      <TableCell className={cell}>
        <Tooltip>
          <TooltipTrigger
            render={
              <button
                type="button"
                onClick={() => onPreview(o.id)}
                className="flex max-w-56 items-center gap-1.5 rounded text-left focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
              />
            }
          >
            {outOfStock && <AlertTriangle aria-label="Has out-of-stock items" className="size-3.5 shrink-0 text-destructive" />}
            <span className="truncate">
              <span className="font-medium">{totalQty(o.items)} pcs</span>
              {!compact && (
                <span className="text-muted-foreground">
                  {" · "}
                  {o.items[0]?.title ?? "—"}
                  {o.items.length > 1 ? ` +${o.items.length - 1} more` : ""}
                </span>
              )}
            </span>
          </TooltipTrigger>
          <TooltipContent className="max-w-sm">
            <ul className="space-y-0.5">
              {o.items.map((i, idx) => (
                <li key={`${i.barcode}-${idx}`}>
                  {i.quantity} × {i.title}
                  {i.variantTitle ? ` (${i.variantTitle})` : ""} <span className="opacity-70">[{i.barcode}]</span>
                  {i.inStock === false ? " — out of stock" : ""}
                </li>
              ))}
            </ul>
          </TooltipContent>
        </Tooltip>
      </TableCell>

      <TableCell className={cn(cell, "text-right font-medium tabular-nums")}>{money(o.total)}</TableCell>

      <TableCell className={cell}>
        {o.payment === "COD" ? (
          <div className="flex flex-col items-start gap-0.5">
            <Badge variant="outline" className="border-orange-300 text-orange-800 dark:border-orange-500/50 dark:text-orange-300">
              COD
            </Badge>
            {!compact && <span className="text-xs text-muted-foreground tabular-nums">{money(o.codAmount)}</span>}
          </div>
        ) : (
          <Badge variant="secondary" className="bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300">
            Prepaid
          </Badge>
        )}
      </TableCell>

      <TableCell className={cell}>
        {o.trackingNumber && o.stage === "pending_shipment" ? (
          <TrackingHover order={o} onOpen={onTracking} />
        ) : o.trackingNumber ? (
          <div className="flex flex-col gap-0.5">
            {!compact && <span className="text-xs text-muted-foreground">{o.courier ? COURIER_LABELS[o.courier] : "Courier"}</span>}
            <span className="font-mono text-xs">{o.trackingNumber}</span>
            {!compact && o.courierStatus && <span className="text-xs text-muted-foreground">{o.courierStatus}</span>}
          </div>
        ) : o.courier ? (
          <span className="text-xs text-muted-foreground">{COURIER_LABELS[o.courier]} · not booked</span>
        ) : (
          <span className="text-muted-foreground">—</span>
        )}
      </TableCell>

      {showStage && (
        <TableCell className={cell}>
          <StageBadge stage={o.stage} />
        </TableCell>
      )}

      <TableCell className={cn(cell, "pr-3")}>
        <div className="flex items-center justify-end gap-1">
          <CommentButton order={o} onClick={() => onComment(o)} />
          {primary && (
            <Button variant="outline" size="xs" disabled={busy} onClick={() => onRowAction(primary, o)}>
              {primary.short}
            </Button>
          )}
          <DropdownMenu>
            <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label={`Actions for order ${o.id}`} />}>
              <MoreHorizontal />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <DropdownMenuItem onClick={() => onPreview(o.id)}>
                <Eye /> Quick preview
              </DropdownMenuItem>
              {canComment && (
                <DropdownMenuItem onClick={() => onComment(o)}>
                  <MessageSquare /> {o.comment ? "Edit comment" : "Add comment"}
                </DropdownMenuItem>
              )}
              {menuDefs.length > 0 && <DropdownMenuSeparator />}
              {menuDefs.map((d) => {
                const Icon = d.icon;
                if (d.needsCourier)
                  return (Object.keys(COURIER_LABELS) as CourierId[]).map((c) => (
                    <DropdownMenuItem key={`${d.key}-${c}`} disabled={busy} onClick={() => onRowAction(d, o, c)}>
                      <Icon /> Book with {COURIER_LABELS[c]}
                    </DropdownMenuItem>
                  ));
                return (
                  <DropdownMenuItem
                    key={d.key}
                    variant={d.destructive ? "destructive" : "default"}
                    disabled={busy}
                    onClick={() => onRowAction(d, o)}
                  >
                    <Icon /> {d.key === "cancel" ? "Cancel order" : d.short}
                  </DropdownMenuItem>
                );
              })}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </TableCell>
    </TableRow>
  );
}

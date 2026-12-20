"use client";

import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ChevronLeft, ChevronRight, Loader2, RefreshCw, Search, X } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/app/app-shell";
import { LiveIndicator } from "@/components/app/live-indicator";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { CourierId, Order, OrderAction } from "@/lib/types";
import { cn } from "@/lib/utils";
import { ActionBar } from "./action-bar";
import { CancelConfirmDialog, FailureReportDialog } from "./action-dialogs";
import { PAGE_SIZE, patchOrder, syncShopify } from "./api";
import { CommentDialog } from "./comment-dialog";
import { notifyError, ROLE_DENIED, useCan } from "./handle-auth";
import { OrderSheet } from "./order-sheet";
import { OrdersTable } from "./orders-table";
import { DensityToggle, QuickFilterChips, ShortcutsHelp } from "./orders-toolbar";
import { parseFilters, type QuickFilterKey } from "./quick-filters";
import { actionApplies, bulkActionsForTab, isTab, permissionForAction, permittedDefs, primaryActionForTab, TAB_LABELS, TAB_ORDER, type ActionDef, type Tab } from "./stage-actions";
import { TrackingDialog } from "./tracking-dialog";
import { useDensity } from "./use-density";
import { useOrderActions } from "./use-order-actions";
import { useOrders } from "./use-orders";

const NO_SELECTION: ReadonlySet<string> = new Set();
/** Targets that own the keyboard: shortcuts never fire while one of these has focus or is open. */
const TYPING_TARGETS = 'input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="combobox"], [role="menu"], [role="listbox"]';
const OPEN_OVERLAYS = '[role="dialog"]:not([data-closed]), [role="alertdialog"]:not([data-closed]), [role="menu"], [role="listbox"]';

export function OrdersView() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const stageParam = searchParams.get("stage");
  const tab: Tab = isTab(stageParam) ? stageParam : "all";

  // ---- search (debounced) ----
  const [qInput, setQInput] = useState("");
  const [q, setQ] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setQ(qInput.trim()), 300);
    return () => clearTimeout(t);
  }, [qInput]);

  const searchRef = useRef<HTMLInputElement>(null);
  const [density, setDensity] = useDensity();
  const [helpOpen, setHelpOpen] = useState(false);

  // ---- quick filters live in the URL (?filter=a,b) ----
  const filters = useMemo(() => parseFilters(searchParams.get("filter")), [searchParams]);
  const filterParam = filters.join(",");

  // ---- page + selection are scoped to (tab, q, filters[, page]) so they reset automatically ----
  const viewKey = `${tab}|${q}|${filterParam}`;
  const [pageState, setPageState] = useState({ key: viewKey, page: 1 });
  const page = pageState.key === viewKey ? pageState.page : 1;
  const setPage = (p: number) => setPageState({ key: viewKey, page: p });

  const selKey = `${viewKey}|${page}`;
  const [selState, setSelState] = useState<{ key: string; ids: ReadonlySet<string> }>({ key: selKey, ids: NO_SELECTION });
  const selectedIds = selState.key === selKey ? selState.ids : NO_SELECTION;
  const setSelected = (ids: Set<string>) => setSelState({ key: selKey, ids });

  const onNewOrders = useCallback((fresh: Order[]) => {
    const MAX_TOASTS = 3;
    for (const o of fresh.slice(0, MAX_TOASTS)) toast.info(`New order #${o.id} — ${o.customerName || "Unknown customer"}`);
    if (fresh.length > MAX_TOASTS) toast.info(`+${fresh.length - MAX_TOASTS} more new orders`);
  }, []);
  const { data, error, loading, counts, updatedAt, live, highlight, refresh } = useOrders({ stage: tab, q, page, filter: filterParam, onNewOrders });
  const orders = useMemo(() => data?.orders ?? [], [data]);
  const selectedOrders = useMemo(() => orders.filter((o) => selectedIds.has(o.id)), [orders, selectedIds]);

  // keyboard row focus (j/k), scoped like the selection
  const [focusState, setFocusState] = useState<{ key: string; id: string | null }>({ key: selKey, id: null });
  const focusedId = focusState.key === selKey && orders.some((o) => o.id === focusState.id) ? focusState.id : null;
  const setFocusedId = (id: string | null) => setFocusState({ key: selKey, id });

  // ---- actions ----
  const actions = useOrderActions(refresh);
  const can = useCan();
  const bulkDefs = useMemo(() => permittedDefs(bulkActionsForTab(tab), can), [tab, can]);
  const selectable = bulkDefs.length > 0;

  // ---- dialogs ----
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [commentOrder, setCommentOrder] = useState<Order | null>(null);
  const [trackingOrder, setTrackingOrder] = useState<Order | null>(null);
  const [syncing, setSyncing] = useState(false);

  function replaceParams(mutate: (p: URLSearchParams) => void) {
    const params = new URLSearchParams(searchParams.toString());
    mutate(params);
    const qs = params.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  }

  function setTab(next: Tab) {
    replaceParams((p) => (next === "all" ? p.delete("stage") : p.set("stage", next)));
  }

  function setFilters(next: QuickFilterKey[]) {
    replaceParams((p) => (next.length ? p.set("filter", next.join(",")) : p.delete("filter")));
  }

  const onCityChange = useCallback(
    async (o: Order, city: string) => {
      try {
        await patchOrder(o.id, { city });
        toast.success(`City for #${o.id} set to ${city}`);
        await refresh();
      } catch (e) {
        notifyError(`Could not update city on #${o.id}`, e);
      }
    },
    [refresh],
  );

  function onRowAction(def: ActionDef, o: Order, courier?: CourierId) {
    if (def.key === "cancel") actions.askCancel([o.id]);
    else if (def.key === "print") actions.print([o.id]);
    else void actions.run(def.key, [o.id], courier);
  }

  async function onSync() {
    if (!can("orders.sync")) {
      toast.error(ROLE_DENIED);
      return;
    }
    setSyncing(true);
    try {
      const r = await syncShopify();
      toast.success("Synced from Shopify", { description: `${r.fetched} fetched, ${r.inserted} new order${r.inserted === 1 ? "" : "s"}.` });
      await refresh();
    } catch (e) {
      notifyError("Shopify sync failed", e);
    } finally {
      setSyncing(false);
    }
  }

  const total = data?.total ?? 0;
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const from = total === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const to = Math.min(total, (page - 1) * PAGE_SIZE + orders.length);
  const working = selectedOrders.some((o) => actions.busy.has(o.id));

  // ---- preview sheet navigation (next/previous order in the current list) ----
  const previewIndex = previewId ? orders.findIndex((o) => o.id === previewId) : -1;
  const sheetNav =
    previewIndex >= 0
      ? {
          index: previewIndex,
          count: orders.length,
          onPrev: () => {
            const o = orders[previewIndex - 1];
            if (o) {
              setPreviewId(o.id);
              setFocusedId(o.id);
            }
          },
          onNext: () => {
            const o = orders[previewIndex + 1];
            if (o) {
              setPreviewId(o.id);
              setFocusedId(o.id);
            }
          },
        }
      : null;

  // ---- keyboard shortcuts ----
  const onKey = useEffectEvent((e: KeyboardEvent) => {
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
    const target = e.target instanceof Element ? e.target : null;
    if (target?.closest(TYPING_TARGETS)) return;
    const modalOpen = previewId !== null || !!commentOrder || !!trackingOrder || !!actions.cancelIds || !!actions.report || helpOpen;
    if (modalOpen || document.querySelector(OPEN_OVERLAYS)) return;

    const move = (delta: number) => {
      if (orders.length === 0) return;
      const i = orders.findIndex((o) => o.id === focusedId);
      const next = i < 0 ? (delta > 0 ? 0 : orders.length - 1) : Math.min(orders.length - 1, Math.max(0, i + delta));
      setFocusedId(orders[next].id);
    };

    switch (e.key) {
      case "j":
        move(1);
        break;
      case "k":
        move(-1);
        break;
      case "x": {
        if (!focusedId || !selectable) return;
        const next = new Set(selectedIds);
        if (next.has(focusedId)) next.delete(focusedId);
        else next.add(focusedId);
        setSelected(next);
        break;
      }
      case "Enter":
        if (!focusedId || target?.closest('button, a, [role="button"], [role="checkbox"]')) return;
        setPreviewId(focusedId);
        break;
      case "a": {
        if (!selectable) {
          toast.error(ROLE_DENIED);
          break;
        }
        if (selectedOrders.length === 0) {
          toast.info("Select rows first", { description: "Focus a row with j/k and press x." });
          break;
        }
        const def = primaryActionForTab(tab);
        if (!def || def.key === "print" || def.key === "cancel") {
          toast.info(tab === "all" ? "Open a stage tab to run its main action" : "Use the action bar to choose a courier");
          break;
        }
        if (!can(permissionForAction(def.key))) {
          toast.error(ROLE_DENIED);
          break;
        }
        if (working) break;
        const ids = selectedOrders.filter((o) => actionApplies(def.key, o.stage)).map((o) => o.id);
        if (ids.length === 0) toast.info(`None of the selected orders can be "${def.label}"`);
        else void actions.run(def.key as OrderAction, ids);
        break;
      }
      case "[":
      case "]": {
        const i = TAB_ORDER.indexOf(tab) + (e.key === "]" ? 1 : -1);
        if (i < 0 || i >= TAB_ORDER.length) return;
        setTab(TAB_ORDER[i]);
        break;
      }
      case "/":
        searchRef.current?.focus();
        searchRef.current?.select();
        break;
      case "?":
        setHelpOpen(true);
        break;
      case "Escape":
        if (selectedIds.size > 0) setSelected(new Set());
        else if (focusedId) setFocusedId(null);
        else return;
        break;
      default:
        return;
    }
    e.preventDefault();
  });
  useEffect(() => {
    const handler = (e: KeyboardEvent) => onKey(e);
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);

  // keep the keyboard-focused row in view (rows carry scroll-mt for the sticky header)
  useEffect(() => {
    if (focusedId) document.querySelector(`[data-order-id="${CSS.escape(focusedId)}"]`)?.scrollIntoView({ block: "nearest" });
  }, [focusedId]);

  return (
    <>
      <PageHeader
        title="Orders"
        description="Track every Shopify order from placement to delivery."
        actions={
          <>
            <LiveIndicator state={live} />
            <div className="relative w-52 sm:w-64">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                ref={searchRef}
                value={qInput}
                onChange={(e) => setQInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key !== "Escape") return;
                  if (qInput) setQInput("");
                  else e.currentTarget.blur();
                }}
                placeholder="Search id, customer, phone, tracking…"
                className="pr-8 pl-8"
                aria-keyshortcuts="/"
                aria-label="Search orders"
              />
              {qInput && (
                <button
                  type="button"
                  aria-label="Clear search"
                  onClick={() => setQInput("")}
                  className="absolute top-1/2 right-2 -translate-y-1/2 rounded text-muted-foreground transition-colors hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
                >
                  <X className="size-4" />
                </button>
              )}
            </div>
            <DensityToggle value={density} onChange={setDensity} />
            <ShortcutsHelp open={helpOpen} onOpenChange={setHelpOpen} />
            {can("orders.sync") && (
              <Button variant="outline" onClick={() => void onSync()} disabled={syncing}>
                {syncing ? <Loader2 className="animate-spin" /> : <RefreshCw />} Sync from Shopify
              </Button>
            )}
          </>
        }
      />

      <div className={cn("space-y-4 p-4 sm:p-6", selectedOrders.length > 0 && "pb-24 sm:pb-24")}>
        <Tabs value={tab} onValueChange={(v) => setTab(v as Tab)}>
          {/* Wraps onto a second row when the screen is narrow, so every stage stays visible (no hidden tabs behind a scrollbar). */}
          <div>
            <TabsList className="h-auto max-w-full flex-wrap justify-start gap-1 group-data-horizontal/tabs:h-auto">
              {TAB_ORDER.map((t) => {
                const n = counts?.[t] ?? 0;
                return (
                  <TabsTrigger key={t} value={t} className="h-8 flex-none gap-1.5 px-2.5">
                    {TAB_LABELS[t]}
                    {counts && (
                      <Badge
                        variant={t === "inv_issue" && n > 0 ? "destructive" : "secondary"}
                        className={cn("h-5 min-w-5 px-1.5 text-xs tabular-nums", n === 0 && t !== tab && "opacity-50")}
                      >
                        {n}
                      </Badge>
                    )}
                  </TabsTrigger>
                );
              })}
            </TabsList>
          </div>
        </Tabs>

        <QuickFilterChips active={filters} onChange={setFilters} />

        {selectedOrders.length > 0 && (
          <ActionBar
            tab={tab}
            selected={selectedOrders}
            working={working}
            onRun={(action, ids, courier) => void actions.run(action, ids, courier)}
            onCancel={actions.askCancel}
            onPrint={actions.print}
            onClear={() => setSelected(new Set())}
          />
        )}

        <OrdersTable
          orders={orders}
          loading={loading}
          error={error}
          onRetry={() => void refresh()}
          tab={tab}
          search={q}
          filtered={filters.length > 0}
          density={density}
          focusedId={focusedId}
          highlight={highlight}
          page={page}
          onFirstPage={() => setPage(1)}
          selectable={selectable}
          selected={selectedIds}
          onSelectedChange={setSelected}
          busyIds={actions.busy}
          onPreview={setPreviewId}
          onComment={setCommentOrder}
          onTracking={setTrackingOrder}
          onCityChange={onCityChange}
          onRowAction={onRowAction}
        />

        <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
          <span>
            {loading ? "Loading…" : total === 0 ? "0 orders" : `Showing ${from}–${to} of ${total}`}
            {updatedAt && !loading && (
              <span className="ml-2 text-xs">{filters.length > 0 && "· filtered "}· updated {new Date(updatedAt).toLocaleTimeString("en-GB")} (auto-refreshes)</span>
            )}
          </span>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" aria-label="Previous page" disabled={page <= 1 || loading} onClick={() => setPage(page - 1)}>
              <ChevronLeft /> Previous
            </Button>
            <span className="tabular-nums">
              Page {page} of {pageCount}
            </span>
            <Button variant="outline" size="sm" aria-label="Next page" disabled={page >= pageCount || loading} onClick={() => setPage(page + 1)}>
              Next <ChevronRight />
            </Button>
          </div>
        </div>
      </div>

      <OrderSheet
        orderId={previewId}
        onClose={() => setPreviewId(null)}
        onChanged={() => void refresh()}
        refreshToken={updatedAt}
        onRecheck={(id) => actions.run("recheck", [id])}
        nav={sheetNav}
      />
      <CommentDialog order={commentOrder} onClose={() => setCommentOrder(null)} onSaved={() => void refresh()} />
      <TrackingDialog order={trackingOrder} onClose={() => setTrackingOrder(null)} />
      <CancelConfirmDialog ids={actions.cancelIds} onConfirm={() => void actions.confirmCancel()} onDismiss={actions.dismissCancel} />
      <FailureReportDialog report={actions.report} onClose={actions.closeReport} onRetryBooking={(r) => void actions.run("book", r.ids, r.courier, true)} />
    </>
  );
}

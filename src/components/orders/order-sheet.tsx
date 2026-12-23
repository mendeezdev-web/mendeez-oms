"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type MutableRefObject } from "react";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Loader2,
  PackageSearch,
  Pencil,
  RefreshCw,
  Save,
  Trash2,
  Truck,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { ACTION_PERMISSION } from "@/lib/auth/permissions";
import { isValidPhone, normalizePhone } from "@/lib/phone";
import { COURIER_LABELS, type Order, type OrderEvent, type OrderItem, type OrderPatch } from "@/lib/types";
import { cn } from "@/lib/utils";
import { fetchOrderDetail, patchOrder } from "./api";
import { CityCombobox } from "./city-combobox";
import { errMsg, fmtDateTime, itemsSubtotal, money } from "./format";
import { notifyError, redirectOn401, useCan } from "./handle-auth";
import { StageBadge } from "./stage-badge";
import { EDITABLE_STAGES } from "./stage-actions";
import { TrackingDialog } from "./tracking-dialog";

type Detail = { order: Order; events: OrderEvent[] };

/** Position of the previewed order inside the list it was opened from (drives prev/next + keyboard). */
export interface SheetNav {
  index: number;
  count: number;
  onPrev: () => void;
  onNext: () => void;
}

/** Sections with unsaved edits register here so a live refresh never overwrites what the user is typing. */
type DirtyRegistry = MutableRefObject<Set<string>>;

function useReportDirty(registry: DirtyRegistry, name: string, dirty: boolean) {
  useEffect(() => {
    const set = registry.current;
    if (dirty) set.add(name);
    else set.delete(name);
    return () => {
      set.delete(name);
    };
  }, [registry, name, dirty]);
}

const INTERACTIVE = 'input, textarea, select, [contenteditable=""], [contenteditable="true"], [role="combobox"], [role="listbox"], [role="menu"], [role="option"], [role="slider"]';

export function OrderSheet({
  orderId,
  onClose,
  onChanged,
  onRecheck,
  nav,
  refreshToken,
}: {
  orderId: string | null;
  onClose: () => void;
  /** Called after any successful edit so the list refreshes. */
  onChanged: () => void;
  /** Runs the "recheck" action for one order (toasts + list refresh handled by the caller). */
  onRecheck: (id: string) => Promise<unknown>;
  nav?: SheetNav | null;
  /** Changes whenever the list was refreshed (live push or poll); the open order is silently re-read then. */
  refreshToken?: number | null;
}) {
  const open = orderId !== null;
  const hasPrev = !!nav && nav.index > 0;
  const hasNext = !!nav && nav.index < nav.count - 1;
  const onPrev = nav?.onPrev;
  const onNext = nav?.onNext;

  // ArrowUp/ArrowDown (or p/n) step through the list. Ignored while typing, in menus/popovers or over a nested dialog.
  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
      const dir = e.key === "ArrowDown" || e.key === "n" ? 1 : e.key === "ArrowUp" || e.key === "p" ? -1 : 0;
      if (!dir) return;
      const t = e.target instanceof Element ? e.target : null;
      if (t?.closest(INTERACTIVE)) return;
      if (document.querySelectorAll('[role="dialog"]:not([data-closed]), [role="alertdialog"]:not([data-closed])').length > 1) return;
      if (document.querySelector('[role="menu"], [role="listbox"]')) return;
      if (dir === 1 && hasNext) onNext?.();
      else if (dir === -1 && hasPrev) onPrev?.();
      else return;
      e.preventDefault();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, hasPrev, hasNext, onPrev, onNext]);

  return (
    <Sheet open={open} onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="gap-0 data-[side=right]:w-full data-[side=right]:sm:max-w-xl">
        <SheetHeader className="border-b pr-12">
          <div className="flex items-center gap-2">
            <SheetTitle>Order #{orderId}</SheetTitle>
            {nav && (
              <div className="flex items-center gap-0.5 text-xs text-muted-foreground">
                <Button variant="ghost" size="icon-xs" aria-label="Previous order (↑ or p)" title="Previous order (↑ or p)" disabled={!hasPrev} onClick={nav.onPrev}>
                  <ChevronUp />
                </Button>
                <Button variant="ghost" size="icon-xs" aria-label="Next order (↓ or n)" title="Next order (↓ or n)" disabled={!hasNext} onClick={nav.onNext}>
                  <ChevronDown />
                </Button>
                <span className="ml-0.5 tabular-nums">
                  {nav.index + 1} / {nav.count}
                </span>
              </div>
            )}
          </div>
          <SheetDescription>Quick preview, edits and history</SheetDescription>
        </SheetHeader>
        {orderId && <SheetBody key={orderId} orderId={orderId} onChanged={onChanged} onRecheck={onRecheck} refreshToken={refreshToken ?? 0} />}
      </SheetContent>
    </Sheet>
  );
}

function SheetBody({
  orderId,
  onChanged,
  onRecheck,
  refreshToken,
}: {
  orderId: string;
  onChanged: () => void;
  onRecheck: (id: string) => Promise<unknown>;
  refreshToken: number;
}) {
  const [data, setData] = useState<Detail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [stale, setStale] = useState(false);

  const [tick, setTick] = useState(0);
  const dirty = useRef<Set<string>>(new Set());
  const seenTick = useRef(-1);
  const loaded = useRef(false);

  useEffect(() => {
    let alive = true;
    // `tick` = explicit load (open, save, retry, "Load latest"): always applied.
    // A bare `refreshToken` change = live refresh: applied unless the user has unsaved edits.
    const explicit = tick !== seenTick.current || !loaded.current;
    seenTick.current = tick;
    fetchOrderDetail(orderId).then(
      (d) => {
        if (!alive) return;
        if (!explicit && dirty.current.size > 0) {
          setStale(true);
          return;
        }
        loaded.current = true;
        setData(d);
        setError(null);
        setStale(false);
      },
      (e) => {
        if (!alive || redirectOn401(e)) return;
        if (explicit) setError(errMsg(e));
      },
    );
    return () => {
      alive = false;
    };
  }, [orderId, tick, refreshToken]);

  const reload = useCallback(() => setTick((n) => n + 1), []);

  const saved = useCallback(async () => {
    reload();
    onChanged();
  }, [reload, onChanged]);

  if (!data) {
    if (error)
      return (
        <div className="space-y-3 p-4">
          <div className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">
            <AlertCircle className="mt-0.5 size-4 shrink-0" /> {error}
          </div>
          <Button variant="outline" size="sm" onClick={reload}>
            <RefreshCw /> Retry
          </Button>
        </div>
      );
    return (
      <div className="space-y-4 p-4">
        <Skeleton className="h-6 w-48" />
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-40 w-full" />
        <Skeleton className="h-24 w-full" />
      </div>
    );
  }

  const { order, events } = data;
  const editable = EDITABLE_STAGES.includes(order.stage);
  const detailsKey = [order.customerName, order.phone, order.address, order.city, order.discount, order.shipping].join("|");

  return (
    <div className="flex-1 space-y-6 overflow-y-auto p-4">
      {stale && (
        <div role="status" className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-200">
          <span className="flex-1">This order changed elsewhere. Your unsaved edits are kept.</span>
          <Button variant="outline" size="xs" onClick={reload}>
            <RefreshCw /> Load latest (discards edits)
          </Button>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <StageBadge stage={order.stage} />
        <Badge variant={order.payment === "COD" ? "outline" : "secondary"}>{order.payment}</Badge>
        <span className="text-xs text-muted-foreground">Placed {fmtDateTime(order.createdAt)}</span>
      </div>

      {order.lastError && (
        <div className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">
          <AlertCircle className="mt-0.5 size-4 shrink-0" />
          <span className="break-words whitespace-pre-wrap">{order.lastError}</span>
        </div>
      )}

      <DetailsSection key={detailsKey} order={order} editable={editable} onSaved={saved} dirtyRegistry={dirty} />

      <ItemsSection
        key={JSON.stringify(order.items)}
        order={order}
        dirtyRegistry={dirty}
        onSaved={saved}
        onRecheck={async () => {
          await onRecheck(order.id);
          await saved();
        }}
      />

      <CourierSection order={order} />

      <CommentSection key={`c-${order.comment}`} order={order} onSaved={saved} dirtyRegistry={dirty} />

      <Timeline events={events} />
    </div>
  );
}

function Section({ title, children, aside }: { title: string; children: React.ReactNode; aside?: React.ReactNode }) {
  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">{title}</h3>
        {aside}
      </div>
      {children}
    </section>
  );
}

function Field({ label, error, children }: { label: string; error?: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label>{label}</Label>
      {children}
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
}

function PlainValue({ children }: { children: React.ReactNode }) {
  return <div className="min-h-5 text-sm break-words whitespace-pre-wrap">{children || "—"}</div>;
}

// ---------------------------------------------------------------- details

function DetailsSection({ order, editable: stageEditable, onSaved, dirtyRegistry }: { order: Order; editable: boolean; onSaved: () => Promise<void>; dirtyRegistry: DirtyRegistry }) {
  const canEdit = useCan()("orders.edit");
  const editable = stageEditable && canEdit;
  const [name, setName] = useState(order.customerName);
  const [phone, setPhone] = useState(order.phone);
  const [address, setAddress] = useState(order.address);
  const [city, setCity] = useState(order.city);
  const [discount, setDiscount] = useState(String(order.discount));
  const [shipping, setShipping] = useState(String(order.shipping));
  const [saving, setSaving] = useState(false);

  const discountN = Number(discount);
  const shippingN = Number(shipping);
  const numbersOk = discount !== "" && shipping !== "" && discountN >= 0 && shippingN >= 0;
  const phoneChanged = phone !== order.phone;
  const phoneErr = !phone
    ? "Phone is required in 03xxxxxxxxx format"
    : !isValidPhone(phone)
      ? "Phone must be 03xxxxxxxxx (11 digits)"
      : undefined;
  const subtotal = itemsSubtotal(order.items);
  const total = subtotal - (numbersOk ? discountN : order.discount) + (numbersOk ? shippingN : order.shipping);

  const patch = useMemo(() => {
    const p: OrderPatch = {};
    if (name !== order.customerName) p.customerName = name;
    if (phone !== order.phone) p.phone = phone;
    if (address !== order.address) p.address = address;
    if (city !== order.city) p.city = city;
    if (numbersOk && discountN !== order.discount) p.discount = discountN;
    if (numbersOk && shippingN !== order.shipping) p.shipping = shippingN;
    return p;
  }, [name, phone, address, city, discountN, shippingN, numbersOk, order]);
  const dirty = Object.keys(patch).length > 0;
  useReportDirty(dirtyRegistry, "details", dirty);

  async function save() {
    setSaving(true);
    try {
      await patchOrder(order.id, patch);
      toast.success(`Order #${order.id} updated`);
      await onSaved();
    } catch (e) {
      notifyError("Could not save changes", e);
    } finally {
      setSaving(false);
    }
  }

  const ro = !editable;
  const plain = !canEdit; // no orders.edit: show plain text instead of (disabled) inputs
  return (
    <Section
      title="Customer & delivery"
      aside={
        plain ? (
          <Badge variant="outline">View only</Badge>
        ) : (
          ro && <span className="text-xs text-muted-foreground">Read-only after dispatch</span>
        )
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Customer">
          {plain ? <PlainValue>{name}</PlainValue> : <Input value={name} disabled={ro} onChange={(e) => setName(e.target.value)} />}
        </Field>
        <Field label="Phone" error={editable && (phoneChanged || !order.phone) ? phoneErr : undefined}>
          {plain ? (
            <PlainValue>{phone}</PlainValue>
          ) : (
            <Input
              value={phone}
              disabled={ro}
              inputMode="tel"
              placeholder="03xxxxxxxxx"
              aria-invalid={editable && !!phoneErr && (phoneChanged || !order.phone)}
              onChange={(e) => setPhone(e.target.value)}
              onBlur={() => {
                const n = normalizePhone(phone);
                if (n) setPhone(n);
              }}
            />
          )}
        </Field>
      </div>
      {order.email && <div className="text-xs text-muted-foreground">{order.email}</div>}
      <Field label="Address">
        {plain ? (
          <PlainValue>{address}</PlainValue>
        ) : (
          <Textarea value={address} disabled={ro} onChange={(e) => setAddress(e.target.value)} className="min-h-16" />
        )}
      </Field>
      <Field label="City (courier list)">
        {plain ? (
          <PlainValue>{city}</PlainValue>
        ) : editable ? (
          <CityCombobox value={city} onChange={(c) => setCity(c)} />
        ) : (
          <Input value={city || "—"} disabled />
        )}
        {!city && editable && (
          <p className="flex items-center gap-1 text-xs text-amber-700 dark:text-amber-300">
            <AlertTriangle className="size-3.5" /> No city — couriers will reject this order until one is picked.
          </p>
        )}
        {!city && order.shopifyCity && (
          <p className="text-xs text-muted-foreground">
            Typed in Shopify: <span dir="auto" className="font-medium text-foreground">{order.shopifyCity}</span>
          </p>
        )}
      </Field>

      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Discount (Rs)">
          {plain ? (
            <PlainValue>{money(order.discount)}</PlainValue>
          ) : (
            <Input type="number" min={0} value={discount} disabled={ro} onChange={(e) => setDiscount(e.target.value)} />
          )}
        </Field>
        <Field label="Shipping (Rs)">
          {plain ? (
            <PlainValue>{money(order.shipping)}</PlainValue>
          ) : (
            <Input type="number" min={0} value={shipping} disabled={ro} onChange={(e) => setShipping(e.target.value)} />
          )}
        </Field>
      </div>

      <dl className="space-y-1 rounded-lg bg-muted/50 p-3 text-sm">
        <Row label="Items subtotal" value={money(subtotal)} />
        <Row label="Discount" value={`− ${money(numbersOk ? discountN : order.discount)}`} />
        <Row label="Shipping" value={`+ ${money(numbersOk ? shippingN : order.shipping)}`} />
        <div className="my-1 h-px bg-border" />
        <Row label="Total" value={money(total)} strong />
        <Row
          label="Payment"
          value={order.payment === "COD" ? `COD · collect ${money(total)}` : "Prepaid · collect Rs 0"}
        />
      </dl>

      {editable && (
        <Button
          onClick={() => void save()}
          disabled={saving || !dirty || !numbersOk || (phoneChanged && !!phoneErr)}
          className="w-full sm:w-auto"
        >
          {saving ? <Loader2 className="animate-spin" /> : <Save />} Save changes
        </Button>
      )}
    </Section>
  );
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className={cn("flex justify-between gap-2", strong && "font-semibold")}>
      <dt className={cn(!strong && "text-muted-foreground")}>{label}</dt>
      <dd className="tabular-nums">{value}</dd>
    </div>
  );
}

// ---------------------------------------------------------------- items

interface ItemDraft {
  barcode: string;
  title: string;
  price: string;
  quantity: string;
}

function StockBadge({ item }: { item: OrderItem }) {
  if (item.inStock === undefined) return <Badge variant="outline">Stock not checked</Badge>;
  if (item.inStock)
    return (
      <Badge variant="secondary" className="bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300">
        <CheckCircle2 /> In stock{item.available !== undefined ? ` (${item.available})` : ""}
      </Badge>
    );
  return (
    <Badge variant="destructive">
      <AlertTriangle /> Out of stock{item.available !== undefined ? ` (${item.available} avail.)` : ""}
    </Badge>
  );
}

function ItemsSection({
  order,
  onSaved,
  onRecheck,
  dirtyRegistry,
}: {
  order: Order;
  onSaved: () => Promise<void>;
  onRecheck: () => Promise<void>;
  dirtyRegistry: DirtyRegistry;
}) {
  const can = useCan();
  const canEdit = can("orders.edit");
  const canRecheck = can(ACTION_PERMISSION.recheck);
  const invIssue = order.stage === "inv_issue";
  const invEdit = invIssue && canEdit;
  const [items, setItems] = useState<OrderItem[]>(order.items);
  const [editing, setEditing] = useState<number | null>(null);
  const [draft, setDraft] = useState<ItemDraft | null>(null);
  const [saving, setSaving] = useState(false);
  const [rechecking, setRechecking] = useState(false);

  const dirty = JSON.stringify(items) !== JSON.stringify(order.items);
  useReportDirty(dirtyRegistry, "items", dirty || editing !== null);

  function startEdit(idx: number) {
    const it = items[idx];
    setEditing(idx);
    setDraft({ barcode: it.barcode, title: it.title, price: String(it.price), quantity: String(it.quantity) });
  }

  const draftValid =
    !!draft && draft.barcode.trim() !== "" && draft.title.trim() !== "" && Number(draft.price) >= 0 && Number(draft.quantity) >= 1 && Number.isInteger(Number(draft.quantity));

  function applyEdit() {
    if (editing === null || !draft || !draftValid) return;
    setItems((prev) =>
      prev.map((it, i) => {
        if (i !== editing) return it;
        const next: OrderItem = {
          ...it,
          barcode: draft.barcode.trim(),
          title: draft.title.trim(),
          price: Number(draft.price),
          quantity: Number(draft.quantity),
        };
        // A swapped barcode invalidates the old stock result and Shopify variant.
        if (next.barcode !== it.barcode) {
          delete next.variantId;
          delete next.inStock;
          delete next.available;
        }
        return next;
      }),
    );
    setEditing(null);
    setDraft(null);
  }

  async function save() {
    setSaving(true);
    try {
      await patchOrder(order.id, { items });
      toast.success(`Items updated on #${order.id}`, { description: "The order was also updated in Shopify." });
      await onSaved();
    } catch (e) {
      notifyError("Could not save items", e);
    } finally {
      setSaving(false);
    }
  }

  async function recheck() {
    setRechecking(true);
    try {
      await onRecheck();
    } finally {
      setRechecking(false);
    }
  }

  return (
    <Section
      title={`Items (${order.items.length})`}
      aside={
        invIssue &&
        canRecheck && (
          <Button variant="outline" size="sm" disabled={rechecking || dirty} onClick={() => void recheck()}>
            {rechecking ? <Loader2 className="animate-spin" /> : <PackageSearch />} Re-check stock
          </Button>
        )
      }
    >
      <ul className="space-y-2">
        {items.map((it, idx) => (
          <li
            key={`${it.lineItemId ?? it.barcode}-${idx}`}
            className={cn(
              "rounded-lg border p-3",
              it.inStock === false && "border-destructive/40 bg-destructive/5",
            )}
          >
            {editing === idx && draft ? (
              <div className="space-y-3">
                <div className="text-xs font-medium text-muted-foreground">Swap item — edit barcode, title, price and quantity</div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="Barcode / SKU">
                    <Input value={draft.barcode} onChange={(e) => setDraft({ ...draft, barcode: e.target.value })} />
                  </Field>
                  <Field label="Title">
                    <Input value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} />
                  </Field>
                  <Field label="Price (per unit)">
                    <Input type="number" min={0} value={draft.price} onChange={(e) => setDraft({ ...draft, price: e.target.value })} />
                  </Field>
                  <Field label="Quantity">
                    <Input type="number" min={1} value={draft.quantity} onChange={(e) => setDraft({ ...draft, quantity: e.target.value })} />
                  </Field>
                </div>
                <div className="flex gap-2">
                  <Button size="sm" disabled={!draftValid} onClick={applyEdit}>
                    Apply
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setEditing(null);
                      setDraft(null);
                    }}
                  >
                    Cancel
                  </Button>
                </div>
              </div>
            ) : (
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 space-y-1">
                  <div className="text-sm font-medium break-words">{it.title}</div>
                  {it.variantTitle && <div className="text-xs text-muted-foreground">{it.variantTitle}</div>}
                  <div className="font-mono text-xs text-muted-foreground">{it.barcode}</div>
                  <StockBadge item={it} />
                </div>
                <div className="shrink-0 text-right text-sm">
                  <div className="tabular-nums">
                    {it.quantity} × {money(it.price)}
                  </div>
                  <div className="font-medium tabular-nums">{money(it.quantity * it.price)}</div>
                  {invEdit && (
                    <div className="mt-1.5 flex justify-end gap-1">
                      <Button variant="outline" size="xs" onClick={() => startEdit(idx)}>
                        <Pencil /> Swap
                      </Button>
                      <Button
                        variant="destructive"
                        size="xs"
                        disabled={items.length <= 1}
                        title={items.length <= 1 ? "An order needs at least one item — cancel the order instead" : "Remove item"}
                        onClick={() => setItems((prev) => prev.filter((_, i) => i !== idx))}
                      >
                        <Trash2 /> Remove
                      </Button>
                    </div>
                  )}
                </div>
              </div>
            )}
          </li>
        ))}
      </ul>
      {invEdit && (
        <div className="space-y-2">
          <p className="text-xs text-muted-foreground">
            Removing or swapping an item also updates the order in Shopify. Once saved, re-check stock — the order returns to
            Confirmed automatically when every piece is available.
          </p>
          {dirty && (
            <div className="flex gap-2">
              <Button size="sm" disabled={saving || editing !== null} onClick={() => void save()}>
                {saving ? <Loader2 className="animate-spin" /> : <Save />} Save item changes (updates Shopify)
              </Button>
              <Button size="sm" variant="outline" disabled={saving} onClick={() => setItems(order.items)}>
                Discard
              </Button>
            </div>
          )}
        </div>
      )}
    </Section>
  );
}

// ---------------------------------------------------------------- courier

function CourierSection({ order }: { order: Order }) {
  const [trackingOpen, setTrackingOpen] = useState(false);
  if (!order.courier && !order.trackingNumber) return null;
  const canTrack = !!order.trackingNumber && ["pending_shipment", "delivered", "returned"].includes(order.stage);
  return (
    <Section title="Courier">
      <dl className="space-y-1 rounded-lg bg-muted/50 p-3 text-sm">
        <Row label="Courier" value={order.courier ? COURIER_LABELS[order.courier] : "—"} />
        <Row label="Tracking number" value={order.trackingNumber || "Not booked"} />
        {order.courierStatus && <Row label="Status" value={order.courierStatus} />}
        {order.gtechOrderId && <Row label="GTECH order" value={order.gtechOrderId} />}
      </dl>
      {canTrack && (
        <>
          <Button variant="outline" size="sm" onClick={() => setTrackingOpen(true)}>
            <Truck /> View tracking history
          </Button>
          <TrackingDialog order={trackingOpen ? order : null} onClose={() => setTrackingOpen(false)} />
        </>
      )}
    </Section>
  );
}

// ---------------------------------------------------------------- comment

function CommentSection({ order, onSaved, dirtyRegistry }: { order: Order; onSaved: () => Promise<void>; dirtyRegistry: DirtyRegistry }) {
  const canComment = useCan()("orders.comment");
  const [text, setText] = useState(order.comment);
  const [saving, setSaving] = useState(false);
  useReportDirty(dirtyRegistry, "comment", canComment && text.trim() !== order.comment.trim());
  if (!canComment) {
    if (!order.comment.trim()) return null;
    return (
      <Section title="Comment">
        <PlainValue>{order.comment}</PlainValue>
      </Section>
    );
  }
  async function save() {
    setSaving(true);
    try {
      await patchOrder(order.id, { comment: text.trim() });
      toast.success("Comment saved");
      await onSaved();
    } catch (e) {
      notifyError("Could not save comment", e);
    } finally {
      setSaving(false);
    }
  }
  return (
    <Section title="Comment">
      <Textarea value={text} onChange={(e) => setText(e.target.value)} placeholder="Add a note for the team…" maxLength={2000} />
      <Button size="sm" variant="outline" disabled={saving || text.trim() === order.comment.trim()} onClick={() => void save()}>
        {saving ? <Loader2 className="animate-spin" /> : <Save />} Save comment
      </Button>
    </Section>
  );
}

// ---------------------------------------------------------------- timeline

function Timeline({ events }: { events: OrderEvent[] }) {
  const sorted = useMemo(() => [...events].sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime()), [events]);
  return (
    <Section title="History">
      {sorted.length === 0 ? (
        <p className="text-sm text-muted-foreground">No events recorded yet.</p>
      ) : (
        <ol className="relative space-y-4 border-l pl-4">
          {sorted.map((e) => (
            <li key={e.id} className="relative">
              <span
                className={cn(
                  "absolute top-1.5 -left-[21px] size-2.5 rounded-full border-2 border-background",
                  e.kind === "error" ? "bg-destructive" : "bg-muted-foreground/50",
                )}
              />
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant={e.kind === "error" ? "destructive" : "outline"} className="capitalize">
                  {e.kind}
                </Badge>
                <span className="text-xs text-muted-foreground">{fmtDateTime(e.at)}</span>
              </div>
              <p className="mt-1 text-sm break-words whitespace-pre-wrap">{e.message}</p>
            </li>
          ))}
        </ol>
      )}
    </Section>
  );
}

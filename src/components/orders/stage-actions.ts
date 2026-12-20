import {
  BadgeCheck,
  CheckCircle2,
  PackageSearch,
  Printer,
  RefreshCw,
  Send,
  Truck,
  XCircle,
  type LucideIcon,
} from "lucide-react";
import { ACTION_PERMISSION, type Permission } from "@/lib/auth/permissions";
import type { OrderAction, Stage } from "@/lib/types";

export type Tab = Stage | "all";
export type ActionKey = OrderAction | "print";

export interface ActionDef {
  key: ActionKey;
  label: string;
  /** Compact label for per-row buttons */
  short: string;
  icon: LucideIcon;
  destructive?: boolean;
  needsCourier?: boolean;
}

const DEFS: Record<ActionKey, ActionDef> = {
  approve: { key: "approve", label: "Approve", short: "Approve", icon: CheckCircle2 },
  cancel: { key: "cancel", label: "Cancel", short: "Cancel", icon: XCircle, destructive: true },
  recheck: { key: "recheck", label: "Re-check stock", short: "Re-check", icon: PackageSearch },
  to_booking: { key: "to_booking", label: "Move to Courier Booking", short: "To booking", icon: Truck },
  book: { key: "book", label: "Book selected", short: "Book", icon: Truck, needsCourier: true },
  approve_booking: { key: "approve_booking", label: "Approve for dispatch", short: "Approve", icon: BadgeCheck },
  print: { key: "print", label: "Print slips", short: "Print slip", icon: Printer },
  dispatch: { key: "dispatch", label: "Dispatch (create in GTECH)", short: "Dispatch", icon: Send },
  refresh_tracking: { key: "refresh_tracking", label: "Refresh tracking", short: "Refresh", icon: RefreshCw },
};

const BY_STAGE: Record<Stage, ActionKey[]> = {
  pending: ["approve", "cancel"],
  inv_issue: ["recheck", "cancel"],
  confirmed: ["to_booking", "cancel"],
  courier_booking: ["book", "cancel"],
  approval: ["approve_booking", "cancel"],
  dispatched: ["print", "dispatch"],
  pending_shipment: ["print", "refresh_tracking"],
  delivered: [],
  returned: [],
  cancelled: [],
};

export function actionsForStage(stage: Stage): ActionDef[] {
  return BY_STAGE[stage].map((k) => DEFS[k]);
}

/** Permission an action needs ("print" is slip printing, everything else comes from ACTION_PERMISSION). */
export function permissionForAction(key: ActionKey): Permission {
  return key === "print" ? "slips.print" : ACTION_PERMISSION[key];
}

/** Keeps only the actions the user may run. */
export function permittedDefs(defs: ActionDef[], can: (p: Permission) => boolean): ActionDef[] {
  return defs.filter((d) => can(permissionForAction(d.key)));
}

/** Bulk-bar actions for a tab. The All tab only offers Cancel + Print (for eligible orders). */
export function bulkActionsForTab(tab: Tab): ActionDef[] {
  if (tab === "all") return [DEFS.cancel, DEFS.print];
  return actionsForStage(tab);
}

export const CANCELLABLE_STAGES: Stage[] = Object.entries(BY_STAGE)
  .filter(([, keys]) => keys.includes("cancel"))
  .map(([s]) => s as Stage);
export const PRINTABLE_STAGES: Stage[] = ["dispatched", "pending_shipment"];
/** Customer/address/city/discount/shipping may be edited only before dispatch. */
export const EDITABLE_STAGES: Stage[] = ["pending", "inv_issue", "confirmed", "courier_booking", "approval"];

export function actionApplies(key: ActionKey, stage: Stage): boolean {
  if (key === "cancel") return CANCELLABLE_STAGES.includes(stage);
  if (key === "print") return PRINTABLE_STAGES.includes(stage);
  return BY_STAGE[stage].includes(key);
}

export const TAB_ORDER: Tab[] = [
  "all",
  "pending",
  "inv_issue",
  "confirmed",
  "courier_booking",
  "approval",
  "dispatched",
  "pending_shipment",
  "delivered",
  "returned",
  "cancelled",
];

export const TAB_LABELS: Record<Tab, string> = {
  all: "All Orders",
  pending: "Pending Orders",
  inv_issue: "Inv Issue",
  confirmed: "Confirmed Orders",
  courier_booking: "Courier Booking",
  approval: "Approval",
  dispatched: "Dispatched",
  pending_shipment: "Pending Shipment",
  delivered: "Delivered to Customer",
  returned: "Return Delivered",
  cancelled: "Cancelled",
};

export function isTab(v: string | null): v is Tab {
  return v !== null && (TAB_ORDER as string[]).includes(v);
}

export const EMPTY_COPY: Record<Tab, { title: string; text: string }> = {
  all: { title: "No orders yet", text: "New Shopify orders appear here within about a minute. You can also sync manually." },
  pending: { title: "No pending orders", text: "Every new order lands here, waiting to be approved or cancelled." },
  inv_issue: { title: "No inventory issues", text: "Orders with at least one out-of-stock item show up here." },
  confirmed: { title: "No confirmed orders", text: "Orders with all items in stock wait here for courier booking." },
  courier_booking: { title: "Nothing to book", text: "Move confirmed orders here, then pick a courier and book them." },
  approval: { title: "Nothing awaiting approval", text: "Booked orders wait here for approval before dispatch." },
  dispatched: { title: "Nothing to dispatch", text: "Approved orders appear here for slip printing and GTECH dispatch." },
  pending_shipment: { title: "No shipments in transit", text: "Orders with the courier appear here with live tracking." },
  delivered: { title: "No delivered orders", text: "Orders the courier confirms as delivered end up here." },
  returned: { title: "No returns", text: "Returned parcels that have reached us show up here." },
  cancelled: { title: "No cancelled orders", text: "Cancelled orders are listed here for reference." },
};

/** The tab's single non-destructive, courier-free action (what the `a` shortcut runs on the selection). */
export function primaryActionForTab(tab: Tab): ActionDef | undefined {
  return bulkActionsForTab(tab).find((d) => !d.destructive && !d.needsCourier && d.key !== "print");
}

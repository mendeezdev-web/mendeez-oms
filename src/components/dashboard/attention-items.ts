import { Clock, MapPinOff, OctagonAlert, TriangleAlert, type LucideIcon } from "lucide-react";
import type { Permission } from "@/lib/auth/permissions";
import type { DashboardData } from "@/lib/dashboard/types";
import type { Severity } from "./status";

export interface AttentionItem {
  key: string;
  label: string;
  hint: string;
  count: number;
  severity: Severity;
  Icon: LucideIcon;
  /** filtered Orders view */
  href: string;
}

/** Permission needed to open an in-app link from the dashboard (null = no specific requirement). */
export function permissionForHref(href: string): Permission | null {
  if (href.startsWith("/orders")) return "orders.view";
  if (href.startsWith("/inventory-sync")) return "inventory.view";
  return null;
}

export function attentionItems(d: DashboardData): AttentionItem[] {
  const a = d.attention;
  return [
    { key: "inv", label: "Inventory issue", hint: "Out-of-stock lines block confirmation", count: a.invIssue, severity: "critical", Icon: OctagonAlert, href: "/orders?stage=inv_issue" },
    { key: "err", label: "Orders with errors", hint: "Last booking, dispatch or stock call failed", count: a.withError, severity: "serious", Icon: TriangleAlert, href: "/orders?filter=has_error" },
    { key: "city", label: "Missing city", hint: "Courier needs an exact city to book", count: a.noCity, severity: "warning", Icon: MapPinOff, href: "/orders?filter=no_city" },
    { key: "stale", label: "Pending over 24 h", hint: "Waiting for approval for more than a day", count: a.stalePending, severity: "warning", Icon: Clock, href: "/orders?stage=pending" },
  ];
}

/** Roles and permissions. Single source of truth for proxy.ts, route handlers and the UI (via /api/auth/me). */

export const ROLES = ["admin", "manager", "order_desk", "dispatcher", "viewer"] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_LABELS: Record<Role, string> = {
  admin: "Admin",
  manager: "Manager",
  order_desk: "Order Desk",
  dispatcher: "Dispatcher",
  viewer: "Viewer",
};
export const ROLE_DESCRIPTIONS: Record<Role, string> = {
  admin: "Full access, including users, settings and every order action.",
  manager: "All order actions including the Approval step, inventory sync runs and logs. Cannot manage users or change settings.",
  order_desk: "Handles new orders: approve, cancel, fix inventory issues, edit customer details, comment, move to Courier Booking and sync from Shopify.",
  dispatcher: "Courier and dispatch work: book couriers, dispatch (create in GTECH), refresh tracking, print slips and comment. Cannot cancel or approve orders.",
  viewer: "Read-only: dashboard, orders and inventory sync reports. Cannot change anything.",
};

export const PERMISSIONS = [
  "dashboard.view",
  "orders.view",
  "orders.comment",
  "orders.edit", // customer details, items, discount/shipping
  "orders.approve", // approve pending orders + re-check stock
  "orders.cancel",
  "orders.book", // move to courier booking + book couriers
  "orders.approve_booking", // the Approval stage
  "orders.dispatch", // dispatch to GTECH + tracking refresh
  "orders.sync", // pull from Shopify now
  "slips.print",
  "inventory.view",
  "inventory.run",
  "logs.view",
  "settings.view",
  "settings.edit",
  "users.manage",
] as const;
export type Permission = (typeof PERMISSIONS)[number];

const ALL = [...PERMISSIONS];
export const ROLE_PERMISSIONS: Record<Role, Permission[]> = {
  admin: ALL,
  manager: ALL.filter((p) => p !== "users.manage" && p !== "settings.edit"),
  order_desk: ["dashboard.view", "orders.view", "orders.comment", "orders.edit", "orders.approve", "orders.cancel", "orders.book", "orders.sync", "inventory.view"],
  dispatcher: ["dashboard.view", "orders.view", "orders.comment", "orders.book", "orders.dispatch", "slips.print", "inventory.view"],
  viewer: ["dashboard.view", "orders.view", "inventory.view"],
};

export function isRole(v: unknown): v is Role {
  return typeof v === "string" && (ROLES as readonly string[]).includes(v);
}
export function can(role: Role | undefined, perm: Permission): boolean {
  return !!role && ROLE_PERMISSIONS[role]?.includes(perm);
}

/** Which permission each order action needs. */
export const ACTION_PERMISSION = {
  approve: "orders.approve",
  recheck: "orders.approve",
  cancel: "orders.cancel",
  to_booking: "orders.book",
  book: "orders.book",
  approve_booking: "orders.approve_booking",
  dispatch: "orders.dispatch",
  refresh_tracking: "orders.dispatch",
} as const satisfies Record<string, Permission>;

/** Page routes -> permission (first matching prefix). */
export const PAGE_PERMISSIONS: [prefix: string, perm: Permission][] = [
  ["/dashboard", "dashboard.view"],
  ["/orders", "orders.view"],
  ["/print", "slips.print"],
  ["/inventory-sync", "inventory.view"],
  ["/logs", "logs.view"],
  ["/settings", "settings.view"],
  ["/users", "users.manage"],
];

/** API routes -> permission by method. `null` = any signed-in user. First match wins, so list specific paths first. */
export const API_PERMISSIONS: { prefix: string; GET?: Permission | null; write?: Permission | null }[] = [
  { prefix: "/api/auth", GET: null, write: null }, // login is excluded before this runs
  { prefix: "/api/live", GET: null }, // per-table permission checked inside the route
  { prefix: "/api/users", GET: "users.manage", write: "users.manage" },
  { prefix: "/api/orders/actions", write: null }, // per-action check inside the route
  { prefix: "/api/orders/sync", write: "orders.sync" },
  { prefix: "/api/orders", GET: "orders.view", write: "orders.comment" }, // PATCH: comment here, other fields re-checked in route
  { prefix: "/api/couriers", GET: "orders.view" },
  { prefix: "/api/slips", GET: "slips.print" },
  { prefix: "/api/dashboard", GET: "dashboard.view" },
  { prefix: "/api/sync/run", write: "inventory.run" },
  { prefix: "/api/sync", GET: "inventory.view", write: "inventory.run" },
  { prefix: "/api/logs", GET: "logs.view" },
  { prefix: "/api/settings/status", GET: "settings.view" },
  { prefix: "/api/settings", GET: "settings.view", write: "settings.edit" },
];

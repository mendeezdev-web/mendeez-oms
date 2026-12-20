"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { BrandLogo } from "@/components/app/brand-logo";
import { Boxes, ClipboardList, KeyRound, LayoutDashboard, LogOut, RefreshCw, ScrollText, Settings, Users } from "lucide-react";
import { cn } from "@/lib/utils";
import { ROLE_LABELS, type Permission } from "@/lib/auth/permissions";
import { ThemeToggle } from "./theme-toggle";
import { useSession } from "./session-provider";
import { ChangePasswordDialog } from "./change-password-dialog";
import { Button } from "@/components/ui/button";
import { useState } from "react";

const NAV: { href: string; label: string; icon: typeof Boxes; perm: Permission }[] = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard, perm: "dashboard.view" },
  { href: "/orders", label: "Orders", icon: ClipboardList, perm: "orders.view" },
  { href: "/inventory-sync", label: "Inventory Sync", icon: RefreshCw, perm: "inventory.view" },
  { href: "/logs", label: "Logs", icon: ScrollText, perm: "logs.view" },
  { href: "/users", label: "Users", icon: Users, perm: "users.manage" },
  { href: "/settings", label: "Settings", icon: Settings, perm: "settings.view" },
];

/** The single uniform shell used by every page. Pages render only their own content inside <PageHeader/> + body. */
export function AppShell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const { user, can, logout, loading, demo } = useSession();
  const [pwOpen, setPwOpen] = useState(false);
  if (path.startsWith("/print") || path === "/login") return <>{children}</>; // chrome-free views
  return (
    <div className="flex min-h-screen">
      <aside className="hidden w-56 shrink-0 border-r bg-sidebar text-sidebar-foreground md:flex md:flex-col">
        <div className="flex h-14 items-center gap-2.5 border-b px-4">
          <BrandLogo height={10} />
          <span className="rounded bg-sidebar-accent px-1.5 py-0.5 text-[10px] font-semibold tracking-wider text-sidebar-accent-foreground">OMS</span>
        </div>
        <nav className="flex flex-col gap-1 p-2">
          {NAV.filter((n) => loading || can(n.perm)).map(({ href, label, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              className={cn(
                "flex items-center gap-2 rounded-md px-3 py-2 text-sm transition-colors hover:bg-sidebar-accent",
                path.startsWith(href) && "bg-sidebar-accent font-medium text-sidebar-accent-foreground",
              )}
            >
              <Icon className="size-4" /> {label}
            </Link>
          ))}
        </nav>
        <div className="mt-auto space-y-1 border-t p-2">
          {user && (
            <div className="px-3 py-2">
              <div className="truncate text-sm font-medium">{user.name}</div>
              <div className="truncate text-xs text-muted-foreground">
                @{user.username} · {ROLE_LABELS[user.role]}
              </div>
            </div>
          )}
          <ThemeToggle />
          {user && (
            <>
              <Button variant="ghost" size="sm" className="w-full justify-start gap-2 px-3" onClick={() => setPwOpen(true)}>
                <KeyRound className="size-4" /> Change password
              </Button>
              <Button variant="ghost" size="sm" className="w-full justify-start gap-2 px-3" onClick={() => void logout()}>
                <LogOut className="size-4" /> Sign out
              </Button>
              <ChangePasswordDialog open={pwOpen} onOpenChange={setPwOpen} />
            </>
          )}
        </div>
      </aside>
      <main className="min-w-0 flex-1">
        {demo.length > 0 && (
          <div role="status" className="border-b bg-amber-100 px-6 py-1.5 text-xs text-amber-900 dark:bg-amber-950 dark:text-amber-200">
            <strong>Demo data</strong> — not connected to live systems: {demo.join(", ")}. Orders, stock and bookings you see here are fake.
          </div>
        )}
        {children}
      </main>
    </div>
  );
}

export function PageHeader({ title, description, actions }: { title: string; description?: string; actions?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-b px-6 py-4">
      <div>
        <h1 className="text-xl font-semibold leading-tight">{title}</h1>
        {description && <p className="text-sm text-muted-foreground">{description}</p>}
      </div>
      {actions && <div className="flex items-center gap-2">{actions}</div>}
    </div>
  );
}

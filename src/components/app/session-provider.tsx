"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/fetcher";
import type { Permission, Role } from "@/lib/auth/permissions";

export interface SessionUser {
  id: string;
  username: string;
  name: string;
  role: Role;
}
interface Ctx {
  user: SessionUser | null;
  permissions: Permission[];
  /** integrations currently serving demo data (empty in production) */
  demo: string[];
  loading: boolean;
  can: (p: Permission) => boolean;
  logout: () => Promise<void>;
}
const SessionContext = createContext<Ctx>({ user: null, permissions: [], demo: [], loading: true, can: () => false, logout: async () => {} });

/** Loads the signed-in user once; every client component reads permissions through useSession().can(...). Server routes remain the real gate. */
export function SessionProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [state, setState] = useState<{ user: SessionUser | null; permissions: Permission[]; demo: string[]; loading: boolean }>({ user: null, permissions: [], demo: [], loading: true });

  useEffect(() => {
    api<{ user: SessionUser; permissions: Permission[]; demo?: string[] }>("/api/auth/me")
      .then((d) => setState({ user: d.user, permissions: d.permissions, demo: d.demo ?? [], loading: false }))
      .catch(() => setState({ user: null, permissions: [], demo: [], loading: false }));
  }, []);

  const logout = useCallback(async () => {
    await api("/api/auth/logout", { method: "POST" }).catch(() => {});
    setState({ user: null, permissions: [], demo: [], loading: false });
    router.replace("/login");
    router.refresh();
  }, [router]);

  const value = useMemo<Ctx>(() => ({ ...state, can: (p) => state.permissions.includes(p), logout }), [state, logout]);
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}
export const useSession = () => useContext(SessionContext);

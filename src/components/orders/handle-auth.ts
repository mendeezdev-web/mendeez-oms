"use client";

import { useCallback } from "react";
import { toast } from "sonner";
import { useSession } from "@/components/app/session-provider";
import type { Permission } from "@/lib/auth/permissions";
import { errMsg } from "./format";

export const ROLE_DENIED = "Your role can't do that";

const statusOf = (e: unknown) => (e as { status?: number } | null)?.status;

/** 401 -> back to the login page. Returns true when the error was a 401 (caller should stop). Safe for silent/background loads. */
export function redirectOn401(e: unknown): boolean {
  if (statusOf(e) !== 401) return false;
  // Full navigation on purpose: drops all client state when the session is gone.
  // eslint-disable-next-line @next/next/no-location-assign-relative-destination
  if (typeof window !== "undefined") window.location.assign("/login");
  return true;
}

/** 401 -> /login, 403 -> toast the server's message. Returns true when handled (caller should not show another error). */
export function handleAuthError(e: unknown): boolean {
  if (redirectOn401(e)) return true;
  if (statusOf(e) === 403) {
    toast.error(errMsg(e));
    return true;
  }
  return false;
}

/** Standard failure toast for a user-triggered request, with 401/403 handled first. */
export function notifyError(title: string, e: unknown) {
  if (handleAuthError(e)) return;
  toast.error(title, { description: errMsg(e) });
}

/** `can(permission)` that stays false while the session is still loading, so gated controls never flash. */
export function useCan(): (p: Permission) => boolean {
  const { can, loading } = useSession();
  return useCallback((p: Permission) => !loading && can(p), [can, loading]);
}

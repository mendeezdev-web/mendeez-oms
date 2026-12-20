"use client";

import { useCallback, useState } from "react";
import { toast } from "sonner";
import type { ActionResult, CourierId, OrderAction } from "@/lib/types";
import { postAction, slipsUrl } from "./api";
import { ACTION_PERMISSION } from "@/lib/auth/permissions";
import { notifyError, ROLE_DENIED, useCan } from "./handle-auth";

const ACTION_VERB: Record<OrderAction, string> = {
  approve: "Approve",
  cancel: "Cancel",
  recheck: "Re-check stock",
  to_booking: "Move to Courier Booking",
  book: "Courier booking",
  approve_booking: "Approve for dispatch",
  dispatch: "Dispatch",
  refresh_tracking: "Refresh tracking",
};

export interface FailureReport {
  title: string;
  succeeded: number;
  failures: ActionResult[];
  /** Offered when a courier gave no clear answer: the person checks the portal, then books again on purpose. */
  retryBooking?: { ids: string[]; courier?: CourierId };
}

/** Runs order actions, reports results (toast + failure list) and refreshes via onDone. */
export function useOrderActions(onDone: () => void | Promise<void>) {
  const can = useCan();
  const [busy, setBusy] = useState<ReadonlySet<string>>(new Set());
  const [report, setReport] = useState<FailureReport | null>(null);
  const [cancelIds, setCancelIds] = useState<string[] | null>(null);

  const run = useCallback(
    async (action: OrderAction, ids: string[], courier?: CourierId, confirmRetry?: boolean): Promise<boolean> => {
      if (ids.length === 0) return false;
      if (!can(ACTION_PERMISSION[action])) {
        toast.error(ROLE_DENIED);
        return false;
      }
      const verb = ACTION_VERB[action];
      setBusy((prev) => new Set([...prev, ...ids]));
      let allOk = false;
      try {
        const res = await postAction({ action, ids, courier, confirmRetry });
        const ok = res.results.filter((r) => r.ok);
        const bad = res.results.filter((r) => !r.ok);
        // Ids the server didn't answer for are surfaced as failures too.
        const answered = new Set(res.results.map((r) => r.id));
        for (const id of ids) if (!answered.has(id)) bad.push({ id, ok: false, message: "No result returned for this order" });
        if (ok.length > 0) {
          if (ok.length === 1 && bad.length === 0 && ok[0].message) toast.success(`#${ok[0].id}: ${ok[0].message}`);
          else toast.success(`${verb}: ${ok.length} order${ok.length === 1 ? "" : "s"} succeeded`);
        }
        if (bad.length > 0) {
          toast.error(`${verb}: ${bad.length} order${bad.length === 1 ? "" : "s"} failed`, {
            description: "See the list of failed orders for details.",
          });
          const uncertain = action === "book" ? bad.filter((b) => b.message.startsWith("UNCERTAIN:")).map((b) => b.id) : [];
          setReport({ title: verb, succeeded: ok.length, failures: bad, retryBooking: uncertain.length ? { ids: uncertain, courier } : undefined });
        }
        allOk = bad.length === 0;
      } catch (e) {
        notifyError(`${verb} failed`, e);
      } finally {
        setBusy((prev) => {
          const next = new Set(prev);
          for (const id of ids) next.delete(id);
          return next;
        });
        await onDone();
      }
      return allOk;
    },
    [onDone, can],
  );

  const print = useCallback(
    (ids: string[]) => {
      if (ids.length === 0) return;
      if (!can("slips.print")) {
        toast.error(ROLE_DENIED);
        return;
      }
      window.open(slipsUrl(ids), "_blank", "noopener");
    },
    [can],
  );

  return {
    busy,
    run,
    print,
    report,
    closeReport: () => setReport(null),
    cancelIds,
    askCancel: (ids: string[]) => ids.length > 0 && setCancelIds(ids),
    dismissCancel: () => setCancelIds(null),
    confirmCancel: async () => {
      const ids = cancelIds;
      setCancelIds(null);
      if (ids) await run("cancel", ids);
    },
  };
}

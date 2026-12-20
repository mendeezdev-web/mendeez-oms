import type { Metadata } from "next";
import { SlipSheet } from "@/components/slips/slip-sheet";

export const metadata: Metadata = { title: "Dispatch slips — Mendeez" };
export const dynamic = "force-dynamic";

type SP = Record<string, string | string[] | undefined>;
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

/** /print/slips?ids=1001,1002[&auto=1] — chrome-free (the app shell skips /print/*). */
export default async function SlipsPage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const ids = [
    ...new Set(
      first(sp.ids)
        .split(",")
        .map((s) => s.trim().replace(/^#/, ""))
        .filter(Boolean),
    ),
  ].slice(0, 300);
  return <SlipSheet ids={ids} auto={first(sp.auto) === "1"} />;
}

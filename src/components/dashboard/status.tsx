import { CheckCircle2, OctagonAlert, TriangleAlert, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export type Severity = "good" | "warning" | "serious" | "critical";

export const SEVERITY: Record<Severity, { label: string; Icon: LucideIcon; token: string; rank: number }> = {
  good: { label: "Clear", Icon: CheckCircle2, token: "--status-good", rank: 0 },
  warning: { label: "Warning", Icon: TriangleAlert, token: "--status-warning", rank: 1 },
  serious: { label: "Serious", Icon: TriangleAlert, token: "--status-serious", rank: 2 },
  critical: { label: "Critical", Icon: OctagonAlert, token: "--status-critical", rank: 3 },
};

/** Status colour, pulled toward the foreground so the icon keeps >=3:1 on both the light and the dark surface. */
export const statusInk = (s: Severity) => `color-mix(in oklab, var(${SEVERITY[s].token}) 72%, var(--foreground))`;
export const statusWash = (s: Severity) => `color-mix(in oklab, var(${SEVERITY[s].token}) 16%, transparent)`;

/** Status is never colour alone: icon + label, text stays in the foreground token. */
export function StatusPill({ severity, label, className }: { severity: Severity; label?: string; className?: string }) {
  const { Icon, label: def } = SEVERITY[severity];
  return (
    <span
      className={cn("inline-flex h-5 items-center gap-1 rounded-full px-2 text-xs font-medium text-foreground", className)}
      style={{ background: statusWash(severity) }}
    >
      <Icon className="size-3" style={{ color: statusInk(severity) }} aria-hidden />
      {label ?? def}
    </span>
  );
}

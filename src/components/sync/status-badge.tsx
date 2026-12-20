import { Loader2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { SyncSummary } from "@/lib/types";

const LABEL: Record<SyncSummary["status"], string> = {
  running: "Running",
  completed: "Completed",
  partial: "Completed with errors",
  failed: "Failed",
  dry_run: "Preview",
};

export function SyncStatusBadge({ status, className }: { status: SyncSummary["status"]; className?: string }) {
  const variant = status === "failed" ? "destructive" : status === "completed" ? "default" : status === "running" ? "secondary" : "outline";
  return (
    <Badge variant={variant} className={cn(status === "partial" && "border-amber-500/50 text-amber-700 dark:text-amber-400", className)}>
      {status === "running" && <Loader2 className="animate-spin" />}
      {LABEL[status]}
    </Badge>
  );
}

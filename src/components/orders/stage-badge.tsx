import { Badge } from "@/components/ui/badge";
import { STAGE_STYLES } from "@/lib/stage-colors";
import { cn } from "@/lib/utils";
import { STAGE_LABELS, type Stage } from "@/lib/types";

/** Stage pill: colour family from STAGE_STYLES + dot + text label (never colour alone). */
export function StageBadge({ stage, className }: { stage: Stage; className?: string }) {
  const s = STAGE_STYLES[stage];
  return (
    <Badge variant="secondary" className={cn("gap-1.5", s.badge, className)}>
      <span aria-hidden className={cn("size-1.5 shrink-0 rounded-full", s.dot)} />
      {STAGE_LABELS[stage]}
    </Badge>
  );
}

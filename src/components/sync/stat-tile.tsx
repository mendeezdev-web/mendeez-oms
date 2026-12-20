import { Card, CardContent } from "@/components/ui/card";
import { CountUp } from "@/components/charts/count-up";
import { cn } from "@/lib/utils";
import { ENTER } from "./viz";

/** Headline number: label, animated value, optional hint. `tone="bad"` is for state (errors), always with the hint/label text. */
export function StatTile({ label, value, hint, tone, format, icon }: { label: string; value: number; hint?: string; tone?: "bad"; format?: (n: number) => string; icon?: React.ReactNode }) {
  return (
    <Card size="sm" className={ENTER}>
      <CardContent>
        <div className="flex items-center gap-1.5 text-xs text-muted-foreground">{icon}{label}</div>
        <div className={cn("text-2xl font-semibold", tone === "bad" && value > 0 && "text-destructive")}>
          <CountUp value={value} format={format} />
        </div>
        {hint && <div className="text-xs text-muted-foreground">{hint}</div>}
      </CardContent>
    </Card>
  );
}

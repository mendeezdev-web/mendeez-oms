import { cn } from "@/lib/utils";
import type { TrackingEvent } from "@/lib/types";
import { fmtDateTime } from "./format";

export function TrackingTimeline({ events, limit }: { events: TrackingEvent[]; limit?: number }) {
  const list = limit ? events.slice(0, limit) : events;
  if (list.length === 0) return <p className="text-sm text-muted-foreground">No tracking events yet.</p>;
  return (
    <ol className="relative space-y-3 border-l pl-4">
      {list.map((e, i) => (
        <li key={`${e.at}-${i}`} className="relative">
          <span
            className={cn(
              "absolute top-1.5 -left-[21px] size-2.5 rounded-full border-2 border-background",
              i === 0 ? "bg-primary" : "bg-muted-foreground/40",
            )}
          />
          <div className="text-sm leading-tight font-medium">{e.status}</div>
          <div className="text-xs text-muted-foreground">
            {fmtDateTime(e.at)}
            {e.location ? ` · ${e.location}` : ""}
          </div>
          {e.note && <div className="mt-0.5 text-xs break-words text-muted-foreground">{e.note}</div>}
        </li>
      ))}
    </ol>
  );
}

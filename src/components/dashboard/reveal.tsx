import { cn } from "@/lib/utils";

/** Fade + slide-in on mount, staggered via `index`. Disabled under prefers-reduced-motion. */
export function Reveal({ index = 0, className, children }: { index?: number; className?: string; children: React.ReactNode }) {
  return (
    <div
      className={cn("animate-in fade-in-0 slide-in-from-bottom-2 duration-500 fill-mode-backwards motion-reduce:animate-none", className)}
      style={{ animationDelay: `${index * 70}ms` }}
    >
      {children}
    </div>
  );
}

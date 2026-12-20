import Image from "next/image";
import { cn } from "@/lib/utils";

/** The Mendeez wordmark. Files live in /public/brand (saved locally from the Mendeez store, so nothing loads from a CDN at runtime).
 *  tone "auto" follows the theme (black on light, white on dark); "on-dark" is always white, for panels that are dark in both themes. */
export function BrandLogo({ height = 20, tone = "auto", className }: { height?: number; tone?: "auto" | "on-dark"; className?: string }) {
  // Intrinsic sizes of the trimmed files: 497x40 (black) and 614x46 (white).
  const black = { w: Math.round((height * 497) / 40), src: "/brand/mendeez-wordmark.png" };
  const white = { w: Math.round((height * 614) / 46), src: "/brand/mendeez-wordmark-white.png" };
  if (tone === "on-dark") return <Image src={white.src} alt="Mendeez" width={white.w} height={height} unoptimized priority className={className} />;
  return (
    <>
      <Image src={black.src} alt="Mendeez" width={black.w} height={height} unoptimized priority className={cn("dark:hidden", className)} />
      <Image src={white.src} alt="" aria-hidden width={white.w} height={height} unoptimized priority className={cn("hidden dark:block", className)} />
    </>
  );
}

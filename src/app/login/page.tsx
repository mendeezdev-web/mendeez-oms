import { Suspense } from "react";
import { BrandLogo } from "@/components/app/brand-logo";
import { LoginForm } from "@/components/app/login-form";

export const metadata = { title: "Sign in · Mendeez OMS" };

const FLOW = ["Pending", "Confirmed", "Courier booking", "Approval", "Dispatched", "Delivered"];

export default function LoginPage() {
  return (
    <div className="grid min-h-screen lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      {/* Brand panel: dark in both themes, desktop only */}
      <aside className="relative hidden flex-col justify-between overflow-hidden border-r border-white/10 bg-zinc-950 p-10 text-white lg:flex">
        <div aria-hidden className="pointer-events-none absolute inset-0 bg-[radial-gradient(60%_50%_at_20%_0%,rgba(255,255,255,0.10),transparent),radial-gradient(50%_40%_at_100%_100%,rgba(255,255,255,0.06),transparent)]" />
        <div aria-hidden className="pointer-events-none absolute inset-0 opacity-[0.07] [background-image:linear-gradient(to_right,white_1px,transparent_1px),linear-gradient(to_bottom,white_1px,transparent_1px)] [background-size:44px_44px] [mask-image:radial-gradient(ellipse_at_center,black,transparent_75%)]" />

        <div className="relative">
          <BrandLogo height={15} tone="on-dark" />
        </div>

        <div className="relative max-w-md">
          <h2 className="text-3xl font-semibold leading-tight tracking-tight">Every order, from placement to your customer&apos;s door.</h2>
          <p className="mt-3 text-sm leading-relaxed text-white/60">Confirm, book couriers, approve and dispatch from one screen, with stock checked against GTECH and synced back to Shopify.</p>
          <ol className="mt-8 space-y-0">
            {FLOW.map((s, i) => (
              <li key={s} className="relative flex items-center gap-3 pb-4 last:pb-0">
                {i < FLOW.length - 1 && <span aria-hidden className="absolute left-[5px] top-3 h-full w-px bg-white/15" />}
                <span aria-hidden className="relative size-[11px] rounded-full border border-white/40 bg-zinc-950" />
                <span className="text-sm text-white/75">{s}</span>
              </li>
            ))}
          </ol>
        </div>

        <p className="relative text-xs text-white/40">© {new Date().getFullYear()} Mendeez · Internal use only</p>
      </aside>

      <main className="flex items-center justify-center bg-background p-6 sm:p-10">
        <div className="w-full max-w-sm">
          <div className="mb-8 flex justify-center lg:hidden">
            <BrandLogo height={15} />
          </div>
          <Suspense>
            <LoginForm />
          </Suspense>
        </div>
      </main>
    </div>
  );
}

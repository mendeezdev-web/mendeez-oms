import Link from "next/link";
import { ShieldAlert } from "lucide-react";
import { PageHeader } from "@/components/app/app-shell";
import { Button } from "@/components/ui/button";

export default function Forbidden() {
  return (
    <>
      <PageHeader title="No access" description="Your role doesn't include this page." />
      <div className="flex flex-col items-center gap-3 p-16 text-center text-muted-foreground">
        <ShieldAlert className="size-10" />
        <p>Ask an admin if you need access to this section.</p>
        <Button render={<Link href="/dashboard" />}>Back to dashboard</Button>
      </div>
    </>
  );
}

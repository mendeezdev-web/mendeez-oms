import { PageHeader } from "@/components/app/app-shell";
import { SettingsView } from "@/components/settings/settings-view";

export default function SettingsPage() {
  return (
    <>
      <PageHeader title="Settings" description="GTECH locations, order policy and integration status." />
      <SettingsView />
    </>
  );
}

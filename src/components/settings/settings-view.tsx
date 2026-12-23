"use client";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { LiveActionsCard } from "./live-actions-card";
import { LocationsTab } from "./locations-tab";
import { PolicyTab } from "./policy-tab";
import { StatusTab } from "./status-tab";

export function SettingsView() {
  return (
    <div className="space-y-4 p-6">
      <LiveActionsCard />
      <Tabs defaultValue="locations">
        <TabsList>
          <TabsTrigger value="locations">GTECH Locations</TabsTrigger>
          <TabsTrigger value="policy">Order policy</TabsTrigger>
          <TabsTrigger value="status">Integrations</TabsTrigger>
        </TabsList>
        <TabsContent value="locations" className="pt-4">
          <LocationsTab />
        </TabsContent>
        <TabsContent value="policy" className="pt-4">
          <PolicyTab />
        </TabsContent>
        <TabsContent value="status" className="pt-4">
          <StatusTab />
        </TabsContent>
      </Tabs>
    </div>
  );
}

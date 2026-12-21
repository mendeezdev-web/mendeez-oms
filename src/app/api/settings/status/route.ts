import { guard, json } from "@/lib/api";
import { env, type ServiceName } from "@/lib/env";

export const dynamic = "force-dynamic";

/** Mirrors REQUIRED in lib/env.ts (variable NAMES only; values are never read into the response). */
const REQUIRED: Record<ServiceName, { label: string; vars: string[] }> = {
  shopify: { label: "Shopify", vars: ["SHOPIFY_STORE_DOMAIN", "SHOPIFY_ADMIN_TOKEN", "SHOPIFY_WEBHOOK_SECRET", "SHOPIFY_LOCATION_ID"] },
  gtech: { label: "GTECH", vars: ["GTECH_BASE_URL", "GTECH_API_KEY"] },
  postex: { label: "PostEx", vars: ["POSTEX_API_TOKEN"] },
  mnp: { label: "M&P", vars: ["MNP_USERNAME", "MNP_PASSWORD"] },
  supabase: { label: "Supabase", vars: ["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY"] },
};

export interface IntegrationStatus {
  service: ServiceName;
  label: string;
  /** all required variables present */
  configured: boolean;
  missing: string[];
}
export interface StatusResponse {
  integrations: IntegrationStatus[];
  cronSecretSet: boolean;
}

export async function GET() {
  return guard("system", async () => {
    const integrations: IntegrationStatus[] = (Object.keys(REQUIRED) as ServiceName[]).map((service) => {
      const missing = REQUIRED[service].vars.filter((k) => !env(k));
      return { service, label: REQUIRED[service].label, configured: missing.length === 0, missing };
    });
    const res: StatusResponse = { integrations, cronSecretSet: !!env("CRON_SECRET") };
    return json(res);
  });
}

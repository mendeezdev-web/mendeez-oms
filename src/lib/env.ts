/** Server-only env access. Never import from client components. */
export type ServiceName = "shopify" | "gtech" | "postex" | "mnp" | "supabase";

const REQUIRED: Record<ServiceName, string[]> = {
  shopify: ["SHOPIFY_STORE_DOMAIN", "SHOPIFY_ADMIN_TOKEN", "SHOPIFY_WEBHOOK_SECRET", "SHOPIFY_LOCATION_ID"],
  gtech: ["GTECH_BASE_URL", "GTECH_STOCK_BASE_URL", "GTECH_API_KEY"],
  postex: ["POSTEX_API_TOKEN"],
  mnp: ["MNP_USERNAME", "MNP_PASSWORD"],
  supabase: ["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY"],
};

export function env(name: string): string | undefined {
  const v = process.env[name];
  return v && v.trim() ? v.trim() : undefined;
}
export function requireEnv(name: string): string {
  const v = env(name);
  if (!v) throw new Error(`Missing environment variable ${name}`);
  return v;
}
/** Names of required variables that are not set for a service. */
export function missingEnv(service: ServiceName): string[] {
  return REQUIRED[service].filter((k) => !env(k));
}

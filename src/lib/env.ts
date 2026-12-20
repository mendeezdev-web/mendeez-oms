/** Server-only env access. Never import from client components. */
export type ServiceName = "shopify" | "gtech" | "postex" | "mnp" | "supabase";

const REQUIRED: Record<ServiceName, string[]> = {
  shopify: ["SHOPIFY_STORE_DOMAIN", "SHOPIFY_ADMIN_TOKEN", "SHOPIFY_WEBHOOK_SECRET", "SHOPIFY_LOCATION_ID"],
  gtech: ["GTECH_BASE_URL", "GTECH_API_KEY"],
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
/**
 * true => the client runs on fake demo data.
 * Development: automatic when credentials are missing. Production: ONLY when FORCE_MOCK=true, so a missing
 * variable fails loudly instead of silently showing fake orders and fake stock to the team.
 */
export function isMock(service: ServiceName): boolean {
  if (env("FORCE_MOCK") === "true") return true;
  if (process.env.NODE_ENV === "production") return false;
  return REQUIRED[service].some((k) => !env(k));
}
/** Names of required variables that are not set for a service. */
export function missingEnv(service: ServiceName): string[] {
  return REQUIRED[service].filter((k) => !env(k));
}
/** Services currently serving demo data (shown as a banner in the UI). */
export function mockServices(): ServiceName[] {
  return (Object.keys(REQUIRED) as ServiceName[]).filter(isMock);
}

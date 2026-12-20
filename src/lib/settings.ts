import { getStore } from "./store";
import { DEFAULT_LOCATIONS, DEFAULT_POLICY, type GtechLocation, type Policy } from "./config";

async function read<T>(key: string, fallback: T): Promise<T> {
  const row = await getStore().get<{ value: T }>("settings", { key });
  return row ? (row.value as T) : fallback;
}
async function write(key: string, value: unknown) {
  await getStore().upsert("settings", { key, value, updated_at: new Date().toISOString() }, "key");
}
export const getLocations = () => read<GtechLocation[]>("gtech_locations", DEFAULT_LOCATIONS);
export const setLocations = (v: GtechLocation[]) => write("gtech_locations", v);
export const getPolicy = async (): Promise<Policy> => ({ ...DEFAULT_POLICY, ...(await read<Partial<Policy>>("policy", {})) });
export const setPolicy = (v: Policy) => write("policy", v);
export const getSetting = read;
export const setSetting = write;

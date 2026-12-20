import type { CourierClient } from "../contracts";
import type { CourierId } from "../types";
import { COURIER_REGISTRY } from "./registry";

export function getCourier(id: CourierId): CourierClient {
  const c = COURIER_REGISTRY[id];
  if (!c) throw new Error(`Unknown courier '${id}'`);
  return c;
}
export function listCities(id: CourierId): Promise<string[]> {
  return getCourier(id).listCities();
}
export function isCourierId(v: string): v is CourierId {
  return Object.prototype.hasOwnProperty.call(COURIER_REGISTRY, v);
}
export { findCityMatch } from "./cities";

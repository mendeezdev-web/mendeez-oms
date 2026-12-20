/** Courier registry. To add a courier: create <name>.ts exporting a CourierClient, add its id to CourierId in types.ts, and add ONE line here. */
import type { CourierClient } from "../contracts";
import type { CourierId } from "../types";
import { mnp } from "./mnp";
import { postex } from "./postex";

export const COURIER_REGISTRY: Record<CourierId, CourierClient> = {
  postex,
  mnp,
};

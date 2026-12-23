/**
 * Master ON/OFF switch for every write to Shopify, PostEx and GTECH. OFF unless the owner turned it on.
 * Fails closed: if the setting cannot be read, nothing is sent.
 */
import { getSetting } from "./settings";

export const LIVE_OFF_MESSAGE = "Live actions are OFF: nothing is sent to Shopify, PostEx or GTECH. Only the owner can turn them on (Settings).";

export async function liveActionsOn(): Promise<boolean> {
  return (await getSetting<{ on?: boolean }>("live_actions", {})).on === true;
}

export async function assertLiveActions(): Promise<void> {
  if (!(await liveActionsOn())) throw new Error(LIVE_OFF_MESSAGE);
}

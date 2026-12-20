import { guard, json } from "@/lib/api";
import { currentUser } from "@/lib/auth/guard";
import { ROLE_PERMISSIONS } from "@/lib/auth/permissions";
import { fail } from "@/lib/api";
import { mockServices } from "@/lib/env";

export async function GET(req: Request) {
  return guard("system", async () => {
    const user = await currentUser(req);
    if (!user) return fail("Not signed in", 401);
    return json({ user, permissions: ROLE_PERMISSIONS[user.role], demo: mockServices() });
  });
}

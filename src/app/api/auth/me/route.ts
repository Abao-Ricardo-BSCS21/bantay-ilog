import { getSessionFromCookies } from "@/lib/auth";
import { jsonError, jsonOk } from "@/lib/http";

export async function GET() {
  const session = await getSessionFromCookies();
  if (!session) return jsonError("Unauthorized", 401);
  return jsonOk({ username: session.sub, role: session.role });
}

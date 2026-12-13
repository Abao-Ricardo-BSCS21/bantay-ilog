import {
  createSessionToken,
  setSessionCookie,
  validateAdminCredentials,
} from "@/lib/auth";
import { handleRouteError, jsonError, jsonOk } from "@/lib/http";
import { z } from "zod";

const bodySchema = z.object({
  username: z.string().min(1),
  password: z.string().min(1),
});

export async function POST(req: Request) {
  try {
    const body = bodySchema.parse(await req.json());
    if (!validateAdminCredentials(body.username, body.password)) {
      return jsonError("Invalid username or password", 401);
    }
    const token = await createSessionToken(body.username);
    const res = jsonOk({ ok: true, username: body.username });
    setSessionCookie(res, token);
    return res;
  } catch (error) {
    return handleRouteError(error);
  }
}

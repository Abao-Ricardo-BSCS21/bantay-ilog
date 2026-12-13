import { requireAdminSession } from "@/lib/auth";
import { handleRouteError, jsonOk } from "@/lib/http";
import { prisma } from "@/lib/prisma";
import { z } from "zod";

type Params = { params: Promise<{ id: string }> };

const patchSchema = z.object({
  label: z.string().max(80).nullable().optional(),
  active: z.boolean().optional(),
  whatsappEnabled: z.boolean().optional(),
  smsEnabled: z.boolean().optional(),
});

export async function PATCH(req: Request, { params }: Params) {
  try {
    await requireAdminSession();
    const { id } = await params;
    const body = patchSchema.parse(await req.json());
    const recipient = await prisma.recipient.update({
      where: { id },
      data: body,
    });
    return jsonOk({ recipient });
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function DELETE(_req: Request, { params }: Params) {
  try {
    await requireAdminSession();
    const { id } = await params;
    await prisma.recipient.delete({ where: { id } });
    return jsonOk({ ok: true });
  } catch (error) {
    return handleRouteError(error);
  }
}

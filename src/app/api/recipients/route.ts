import { requireAdminSession } from "@/lib/auth";
import { handleRouteError, jsonError, jsonOk } from "@/lib/http";
import { isValidPhilippinePhone, normalizePhilippinePhone } from "@/lib/phone";
import { prisma } from "@/lib/prisma";
import { recipientSchema } from "@/lib/validators";

export async function GET() {
  try {
    await requireAdminSession();
    const recipients = await prisma.recipient.findMany({
      orderBy: { createdAt: "asc" },
    });
    return jsonOk({
      recipients: recipients.map((r) => ({
        ...r,
        createdAt: r.createdAt.toISOString(),
        updatedAt: r.updatedAt.toISOString(),
      })),
    });
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function POST(req: Request) {
  try {
    await requireAdminSession();
    const body = recipientSchema.parse(await req.json());
    if (!isValidPhilippinePhone(body.phoneNumber)) {
      return jsonError(
        "Phone must be Philippine mobile format +639XXXXXXXXX (09XXXXXXXXX also accepted)",
      );
    }
    const phone = normalizePhilippinePhone(body.phoneNumber)!;

    const recipient = await prisma.recipient.create({
      data: {
        phoneNumber: phone,
        label: body.label,
        whatsappEnabled: body.whatsappEnabled ?? true,
        smsEnabled: body.smsEnabled ?? false,
      },
    });

    return jsonOk({ recipient }, { status: 201 });
  } catch (error) {
    return handleRouteError(error);
  }
}

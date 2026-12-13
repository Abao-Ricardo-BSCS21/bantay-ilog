import { isWhatsAppChannelEnabled } from "@/lib/alerts/channels";
import { describeWhatsAppConfig } from "@/lib/alerts/whatsapp";
import { requireAdminSession } from "@/lib/auth";
import { handleRouteError, jsonOk } from "@/lib/http";

export async function GET() {
  try {
    await requireAdminSession();
    return jsonOk({
      channelEnabled: isWhatsAppChannelEnabled(),
      ...describeWhatsAppConfig(),
    });
  } catch (error) {
    return handleRouteError(error);
  }
}

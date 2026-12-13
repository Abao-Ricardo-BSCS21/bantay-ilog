import { requireAdminSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { deviceOnlineStatus, readingStatus } from "@/lib/readings";
import { effectiveNearWarningCm } from "@/lib/thresholds";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Server-Sent Events feed (~8s). Clients may also poll GET /api/readings.
 */
export async function GET(req: Request) {
  try {
    await requireAdminSession();
  } catch {
    return new Response(JSON.stringify({ error: "Unauthorized" }), {
      status: 401,
      headers: { "Content-Type": "application/json" },
    });
  }

  const encoder = new TextEncoder();
  let closed = false;
  let interval: ReturnType<typeof setInterval> | undefined;
  let heartbeat: ReturnType<typeof setInterval> | undefined;

  const stream = new ReadableStream({
    async start(controller) {
      const cleanup = () => {
        closed = true;
        if (interval) clearInterval(interval);
        if (heartbeat) clearInterval(heartbeat);
      };

      const send = async () => {
        if (closed) return;
        try {
          const device = await prisma.device.findFirst({
            where: { active: true },
            orderBy: { createdAt: "asc" },
          });
          if (!device) {
            controller.enqueue(
              encoder.encode(
                `event: update\ndata: ${JSON.stringify({ empty: true })}\n\n`,
              ),
            );
            return;
          }
          const latest = await prisma.reading.findFirst({
            where: { deviceId: device.id },
            orderBy: { recordedAt: "desc" },
          });
          const payload = {
            deviceId: device.deviceId,
            name: device.name,
            nearWarningCm: effectiveNearWarningCm(
              device.warningCm,
              device.nearWarningCm,
            ),
            warningCm: device.warningCm,
            criticalCm: device.criticalCm,
            latest: latest
              ? {
                  waterLevelCm: latest.waterLevelCm,
                  distanceCm: latest.distanceCm,
                  batteryV: latest.batteryV,
                  signalRssi: latest.signalRssi,
                  status: readingStatus(latest, device),
                  recordedAt: latest.recordedAt.toISOString(),
                }
              : null,
            connectivity: deviceOnlineStatus(latest, device.offlineMinutes),
            serverTime: new Date().toISOString(),
          };
          controller.enqueue(
            encoder.encode(`event: update\ndata: ${JSON.stringify(payload)}\n\n`),
          );
        } catch (err) {
          console.error("SSE error", err);
        }
      };

      await send();
      interval = setInterval(() => {
        void send();
      }, 8000);

      heartbeat = setInterval(() => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(`: ping\n\n`));
        } catch {
          cleanup();
        }
      }, 15000);

      req.signal.addEventListener("abort", () => {
        cleanup();
        try {
          controller.close();
        } catch {
          /* already closed */
        }
      });
    },
    cancel() {
      closed = true;
      if (interval) clearInterval(interval);
      if (heartbeat) clearInterval(heartbeat);
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}

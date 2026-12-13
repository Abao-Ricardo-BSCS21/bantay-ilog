import { PrismaClient } from "@prisma/client";
import { createHash, randomBytes } from "crypto";

const prisma = new PrismaClient();

function hashApiKey(rawKey: string): string {
  return createHash("sha256").update(rawKey).digest("hex");
}

function generateKey(): { rawKey: string; prefix: string; hash: string } {
  const rawKey = `blk_${randomBytes(24).toString("base64url")}`;
  return {
    rawKey,
    prefix: rawKey.slice(0, 12),
    hash: hashApiKey(rawKey),
  };
}

async function main() {
  await prisma.alert.deleteMany();
  await prisma.reading.deleteMany();
  await prisma.recipient.deleteMany();
  await prisma.device.deleteMany();
  await prisma.appSetting.deleteMany();

  const key = generateKey();

  const device = await prisma.device.create({
    data: {
      deviceId: "capiz-roxas-01",
      name: "Roxas River Gauge",
      location: "Panay River, Roxas City, Capiz",
      apiKeyHash: key.hash,
      apiKeyPrefix: key.prefix,
      mountingHeightCm: 400,
      warning1Cm: 200,
      warning2Cm: 250,
      warning3Cm: 285,
      criticalCm: 320,
      offlineMinutes: 15,
    },
  });

  await prisma.recipient.createMany({
    data: [
      {
        phoneNumber: "+639171234567",
        label: "LGU Disaster Desk",
        active: true,
        whatsappEnabled: true,
        smsEnabled: true,
      },
      {
        phoneNumber: "+639185551122",
        label: "Barangay Captain",
        active: true,
        whatsappEnabled: true,
        smsEnabled: true,
      },
    ],
  });

  await prisma.appSetting.create({
    data: {
      id: "global",
      value: {
        timezone: "Asia/Manila",
        pollSeconds: 8,
        alertChannels: "telegram,sms",
      },
    },
  });

  const now = Date.now();
  const readings = [];
  for (let i = 0; i < 96; i++) {
    // last 24h every 15 minutes
    const t = new Date(now - (95 - i) * 15 * 60 * 1000);
    const wave = Math.sin(i / 8) * 25;
    const waterLevelCm = 210 + wave + (i > 70 ? (i - 70) * 1.8 : 0);
    const distanceCm = device.mountingHeightCm - waterLevelCm;
    readings.push({
      deviceId: device.id,
      distanceCm: Math.round(distanceCm * 10) / 10,
      waterLevelCm: Math.round(waterLevelCm * 10) / 10,
      batteryV: 12.4 - i * 0.005,
      signalRssi: -65 - Math.floor(Math.random() * 15),
      recordedAt: t,
    });
  }

  // add a 7-day sparse series
  for (let d = 6; d >= 1; d--) {
    for (let h = 0; h < 24; h += 3) {
      const t = new Date(now - d * 24 * 60 * 60 * 1000 - h * 60 * 60 * 1000);
      const waterLevelCm = 200 + Math.sin(d + h / 6) * 30;
      readings.push({
        deviceId: device.id,
        distanceCm: Math.round((device.mountingHeightCm - waterLevelCm) * 10) / 10,
        waterLevelCm: Math.round(waterLevelCm * 10) / 10,
        batteryV: 12.6,
        signalRssi: -70,
        recordedAt: t,
      });
    }
  }

  await prisma.reading.createMany({ data: readings });

  await prisma.alert.createMany({
    data: [
      {
        deviceId: device.id,
        waterLevelCm: 205,
        thresholdType: "WARNING_1",
        thresholdCm: 200,
        recipientPhone: "-1001234567890",
        status: "SENT",
        source: "SERVER",
        channel: "TELEGRAM",
        message: "WARNING_1: 205.0 cm",
        providerMessageId: "dry-run-tg-seed-1",
        requestPayload: JSON.stringify({
          chat_id: "-1001234567890",
          text: "Bantay Ilog — WARNING LEVEL 1",
        }),
        createdAt: new Date(now - 4 * 60 * 60 * 1000),
      },
      {
        deviceId: device.id,
        waterLevelCm: 255,
        thresholdType: "WARNING_2",
        thresholdCm: 250,
        recipientPhone: "+639171234567",
        status: "SENT",
        source: "SERVER",
        channel: "SMS",
        message: "WARNING_2: 255.0 cm",
        providerMessageId: "dry-run-sms-seed-1",
        createdAt: new Date(now - 3 * 60 * 60 * 1000),
      },
      {
        deviceId: device.id,
        waterLevelCm: 255,
        thresholdType: "WARNING_2",
        thresholdCm: 250,
        recipientPhone: "+639171234567",
        status: "SENT",
        source: "SERVER",
        channel: "WHATSAPP",
        message: "WARNING_2: 255.0 cm",
        providerMessageId: "dry-run-seed-1",
        requestPayload: JSON.stringify({
          messaging_product: "whatsapp",
          to: "639171234567",
          type: "template",
        }),
        createdAt: new Date(now - 3 * 60 * 60 * 1000),
      },
      {
        deviceId: device.id,
        waterLevelCm: 290,
        thresholdType: "WARNING_3",
        thresholdCm: 285,
        recipientPhone: "+639185551122",
        status: "SENT",
        source: "SERVER",
        channel: "WHATSAPP",
        message: "WARNING_3: 290.0 cm",
        providerMessageId: "dry-run-seed-2",
        createdAt: new Date(now - 3 * 60 * 60 * 1000),
      },
      {
        deviceId: device.id,
        waterLevelCm: 328,
        thresholdType: "CRITICAL",
        thresholdCm: 320,
        recipientPhone: "+639171234567",
        status: "FAILED",
        source: "DEVICE",
        channel: "SMS",
        message: "CRITICAL: water 328cm (legacy SMS sample)",
        createdAt: new Date(now - 26 * 60 * 60 * 1000),
      },
    ],
  });

  const { writeFileSync, mkdirSync } = await import("fs");
  mkdirSync("scripts", { recursive: true });
  writeFileSync("scripts/.demo-device-key", key.rawKey + "\n", "utf8");

  console.log("Seed complete.");
  console.log("Demo deviceId:", device.deviceId);
  console.log("Demo API key (save this — shown once):", key.rawKey);
  console.log("Also written to scripts/.demo-device-key (gitignored).");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

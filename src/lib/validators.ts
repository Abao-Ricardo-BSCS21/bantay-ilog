import { z } from "zod";

export const readingIngestSchema = z.object({
  deviceId: z.string().min(1).max(64),
  distanceCm: z.number().finite().min(0).max(1000),
  waterLevelCm: z.number().finite().min(0).max(2000),
  batteryV: z.number().finite().min(0).max(20).optional(),
  signalRssi: z.number().int().min(-150).max(0).optional(),
  timestamp: z.union([z.string().datetime(), z.number().int()]).optional(),
});

export const alertIngestSchema = z.object({
  deviceId: z.string().min(1).max(64),
  waterLevelCm: z.number().finite().min(0).max(2000),
  thresholdType: z.enum(["WARNING", "CRITICAL"]),
  thresholdCm: z.number().finite().min(0).max(2000),
  recipientPhone: z.string().min(10).max(20),
  status: z.enum(["SENT", "FAILED"]).default("SENT"),
  message: z.string().max(320).optional(),
  timestamp: z.union([z.string().datetime(), z.number().int()]).optional(),
});

export const deviceCreateSchema = z.object({
  deviceId: z
    .string()
    .min(2)
    .max(64)
    .regex(/^[a-zA-Z0-9_-]+$/, "Use letters, numbers, _ or -"),
  name: z.string().min(2).max(120),
  location: z.string().max(200).optional(),
  mountingHeightCm: z.number().finite().min(50).max(2000).optional(),
  warningCm: z.number().finite().min(0).max(2000).optional(),
  criticalCm: z.number().finite().min(0).max(2000).optional(),
  offlineMinutes: z.number().int().min(1).max(1440).optional(),
});

export const deviceUpdateSchema = z.object({
  name: z.string().min(2).max(120).optional(),
  location: z.string().max(200).nullable().optional(),
  mountingHeightCm: z.number().finite().min(50).max(2000).optional(),
  warningCm: z.number().finite().min(0).max(2000).optional(),
  criticalCm: z.number().finite().min(0).max(2000).optional(),
  offlineMinutes: z.number().int().min(1).max(1440).optional(),
  active: z.boolean().optional(),
});

export const recipientSchema = z.object({
  phoneNumber: z.string().min(10).max(20),
  label: z.string().max(80).optional(),
  whatsappEnabled: z.boolean().optional(),
  smsEnabled: z.boolean().optional(),
});

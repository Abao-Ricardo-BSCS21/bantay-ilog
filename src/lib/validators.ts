import { z } from "zod";
import {
  DEFAULT_THRESHOLDS,
  validateThresholdOrder,
  type ThresholdFields,
} from "@/lib/thresholds";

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
  thresholdType: z.enum(["WARNING_1", "WARNING_2", "WARNING_3", "CRITICAL"]),
  thresholdCm: z.number().finite().min(0).max(2000),
  recipientPhone: z.string().min(10).max(20),
  status: z.enum(["SENT", "FAILED"]).default("SENT"),
  message: z.string().max(320).optional(),
  timestamp: z.union([z.string().datetime(), z.number().int()]).optional(),
});

const cm = z.number().finite().min(0).max(2000);

const statusUpdateMinLevel = z.enum([
  "NORMAL",
  "WARNING_1",
  "WARNING_2",
  "WARNING_3",
  "CRITICAL",
]);

export const deviceCreateSchema = z.object({
  deviceId: z
    .string()
    .min(2)
    .max(64)
    .regex(/^[a-zA-Z0-9_-]+$/, "Use letters, numbers, _ or -"),
  name: z.string().min(2).max(120),
  location: z.string().max(200).optional(),
  mountingHeightCm: z.number().finite().min(50).max(2000).optional(),
  warning1Cm: cm.optional(),
  warning2Cm: cm.optional(),
  warning3Cm: cm.optional(),
  criticalCm: cm.optional(),
  offlineMinutes: z.number().int().min(1).max(1440).optional(),
  statusUpdatesEnabled: z.boolean().optional(),
  statusUpdateIntervalMinutes: z.number().int().min(1).max(1440).optional(),
  statusUpdateMinLevel: statusUpdateMinLevel.optional(),
});

export const deviceUpdateSchema = z.object({
  name: z.string().min(2).max(120).optional(),
  location: z.string().max(200).nullable().optional(),
  mountingHeightCm: z.number().finite().min(50).max(2000).optional(),
  warning1Cm: cm.optional(),
  warning2Cm: cm.optional(),
  warning3Cm: cm.optional(),
  criticalCm: cm.optional(),
  offlineMinutes: z.number().int().min(1).max(1440).optional(),
  statusUpdatesEnabled: z.boolean().optional(),
  statusUpdateIntervalMinutes: z.number().int().min(1).max(1440).optional(),
  statusUpdateMinLevel: statusUpdateMinLevel.optional(),
  active: z.boolean().optional(),
});

export const recipientSchema = z.object({
  phoneNumber: z.string().min(10).max(20),
  label: z.string().max(80).optional(),
  whatsappEnabled: z.boolean().optional(),
  smsEnabled: z.boolean().optional(),
});

export const alertTestSchema = z.object({
  channel: z.enum(["telegram", "sms", "whatsapp"]).optional(),
  phoneNumber: z.string().min(10).max(20).optional(),
  recipientId: z.string().optional(),
});

export function resolvedThresholds(
  input: Partial<ThresholdFields>,
  existing?: ThresholdFields,
): ThresholdFields & { error: string | null } {
  const warning1Cm =
    input.warning1Cm ?? existing?.warning1Cm ?? DEFAULT_THRESHOLDS.warning1Cm;
  const warning2Cm =
    input.warning2Cm ?? existing?.warning2Cm ?? DEFAULT_THRESHOLDS.warning2Cm;
  const warning3Cm =
    input.warning3Cm ?? existing?.warning3Cm ?? DEFAULT_THRESHOLDS.warning3Cm;
  const criticalCm =
    input.criticalCm ?? existing?.criticalCm ?? DEFAULT_THRESHOLDS.criticalCm;
  return {
    warning1Cm,
    warning2Cm,
    warning3Cm,
    criticalCm,
    error: validateThresholdOrder(
      warning1Cm,
      warning2Cm,
      warning3Cm,
      criticalCm,
    ),
  };
}

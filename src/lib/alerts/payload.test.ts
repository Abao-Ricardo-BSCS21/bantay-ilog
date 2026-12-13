import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseAlertChannels } from "./channels";
import {
  buildPlainTextAlert,
  buildSmsAlert,
  buildTelegramAlert,
  buildTemplateBodyParameters,
  buildWhatsAppTemplatePayload,
  buildWhatsAppTextPayload,
  eventHeadline,
  formatManilaDateTime,
  statusEmoji,
} from "./payload";
import { toSemaphoreNumber } from "./semaphore";
import { detectAlertEvent } from "./transitions";
import {
  effectiveNearWarningCm,
  statusForLevel,
  statusLabel,
  validateThresholdOrder,
} from "@/lib/thresholds";

const params = {
  deviceName: "Roxas River Gauge",
  waterLevelCm: 255.5,
  status: "WARNING" as const,
  thresholdCm: 250,
  recordedAt: new Date("2026-12-13T05:00:00.000Z"),
  location: "Panay River, Roxas City, Capiz",
  distanceCm: 144.5,
  dashboardUrl: "https://bantay.example",
};

describe("WhatsApp payload builder", () => {
  it("builds plain text with device, level, status, time", () => {
    const text = buildPlainTextAlert(params);
    assert.match(text, /WARNING/);
    assert.match(text, /Roxas River Gauge/);
    assert.match(text, /255\.5 cm/);
    assert.match(text, /250 cm/);
    assert.match(text, /2026-12-13 05:00:00 UTC/);
  });

  it("builds template body parameters in order", () => {
    const body = buildTemplateBodyParameters(params);
    assert.equal(body.length, 4);
    assert.equal(body[0].text, "Roxas River Gauge");
    assert.equal(body[1].text, "255.5");
    assert.equal(body[2].text, "WARNING");
    assert.equal(body[3].text, "2026-12-13 05:00:00 UTC");
  });

  it("builds Graph API template payload with digits-only to", () => {
    const payload = buildWhatsAppTemplatePayload({
      toE164: "+639171234567",
      templateName: "bantay_ilog_alert",
      languageCode: "en",
      params,
    });
    assert.equal(payload.messaging_product, "whatsapp");
    assert.equal(payload.to, "639171234567");
    assert.equal(payload.type, "template");
    assert.equal(payload.template.name, "bantay_ilog_alert");
  });

  it("builds text payload for 24h window testing", () => {
    const payload = buildWhatsAppTextPayload({
      toE164: "+639171234567",
      params,
    });
    assert.equal(payload.type, "text");
    assert.match(payload.text.body, /Bantay Ilog/);
  });

  it("builds ALL_CLEAR plain text", () => {
    const text = buildPlainTextAlert({
      ...params,
      status: "ALL_CLEAR",
      waterLevelCm: 200,
    });
    assert.match(text, /ALL CLEAR/);
    assert.match(text, /200\.0 cm/);
  });

  it("maps NEAR_WARNING in template status field", () => {
    const body = buildTemplateBodyParameters({
      ...params,
      status: "NEAR_WARNING",
    });
    assert.equal(body[2].text, "NEAR WARNING");
  });
});

describe("Telegram payload", () => {
  it("includes emoji, device, level, threshold, distance, Manila time, dashboard", () => {
    const text = buildTelegramAlert(params);
    assert.match(text, /🟠/);
    assert.match(text, /WARNING/);
    assert.match(text, /Roxas River Gauge/);
    assert.match(text, /255\.5 cm/);
    assert.match(text, /Threshold: 250 cm/);
    assert.match(text, /Distance to surface: 144\.5 cm/);
    assert.match(text, /2026-12-13 13:00:00 PHT/);
    assert.match(text, /Dashboard: https:\/\/bantay\.example/);
  });

  it("uses yellow emoji for near warning", () => {
    const text = buildTelegramAlert({ ...params, status: "NEAR_WARNING" });
    assert.equal(statusEmoji("NEAR_WARNING"), "🟡");
    assert.match(text, /NEAR WARNING/);
  });

  it("formats ALL_CLEAR without threshold line", () => {
    const text = buildTelegramAlert({
      ...params,
      status: "ALL_CLEAR",
      waterLevelCm: 180,
    });
    assert.match(text, /✅/);
    assert.match(text, /ALL CLEAR/);
    assert.match(text, /back to normal: 180\.0 cm/);
    assert.doesNotMatch(text, /Threshold:/);
  });
});

describe("Semaphore SMS payload", () => {
  it("stays under 160 characters and does not start with TEST", () => {
    const text = buildSmsAlert(params);
    assert.ok(text.length <= 160);
    assert.equal(text.slice(0, 4).toUpperCase() === "TEST", false);
    assert.match(text, /Bantay Ilog/);
    assert.match(text, /WARNING/);
    assert.match(text, /256cm/);
  });

  it("formats Philippine numbers as 639xx", () => {
    assert.equal(toSemaphoreNumber("+639171234567"), "639171234567");
    assert.equal(toSemaphoreNumber("09171234567"), "639171234567");
    assert.equal(toSemaphoreNumber("639171234567"), "639171234567");
  });
});

describe("detectAlertEvent", () => {
  it("fires NEAR_WARNING on NORMAL → NEAR_WARNING", () => {
    assert.equal(detectAlertEvent("NORMAL", "NEAR_WARNING"), "NEAR_WARNING");
  });
  it("fires WARNING on NEAR_WARNING → WARNING", () => {
    assert.equal(detectAlertEvent("NEAR_WARNING", "WARNING"), "WARNING");
  });
  it("fires WARNING on NORMAL → WARNING (jump)", () => {
    assert.equal(detectAlertEvent("NORMAL", "WARNING"), "WARNING");
  });
  it("fires CRITICAL on WARNING → CRITICAL", () => {
    assert.equal(detectAlertEvent("WARNING", "CRITICAL"), "CRITICAL");
  });
  it("fires CRITICAL on NORMAL → CRITICAL (jump)", () => {
    assert.equal(detectAlertEvent("NORMAL", "CRITICAL"), "CRITICAL");
  });
  it("fires CRITICAL on NEAR_WARNING → CRITICAL (jump)", () => {
    assert.equal(detectAlertEvent("NEAR_WARNING", "CRITICAL"), "CRITICAL");
  });
  it("fires ALL_CLEAR on WARNING → NORMAL when enabled", () => {
    assert.equal(detectAlertEvent("WARNING", "NORMAL"), "ALL_CLEAR");
  });
  it("fires ALL_CLEAR on NEAR_WARNING → NORMAL when enabled", () => {
    assert.equal(detectAlertEvent("NEAR_WARNING", "NORMAL"), "ALL_CLEAR");
  });
  it("does not fire on downward CRITICAL → WARNING", () => {
    assert.equal(detectAlertEvent("CRITICAL", "WARNING"), null);
  });
  it("does not fire on downward WARNING → NEAR_WARNING", () => {
    assert.equal(detectAlertEvent("WARNING", "NEAR_WARNING"), null);
  });
  it("does not fire when status unchanged", () => {
    assert.equal(detectAlertEvent("WARNING", "WARNING"), null);
    assert.equal(detectAlertEvent("NEAR_WARNING", "NEAR_WARNING"), null);
  });
});

describe("thresholds", () => {
  it("defaults nearWarningCm to 80% of warningCm", () => {
    assert.equal(effectiveNearWarningCm(250, null), 200);
    assert.equal(effectiveNearWarningCm(250, 180), 180);
  });

  it("classifies NEAR_WARNING below WARNING", () => {
    assert.equal(statusForLevel(199, 250, 320, 200), "NORMAL");
    assert.equal(statusForLevel(200, 250, 320, 200), "NEAR_WARNING");
    assert.equal(statusForLevel(249.9, 250, 320, 200), "NEAR_WARNING");
    assert.equal(statusForLevel(250, 250, 320, 200), "WARNING");
    assert.equal(statusForLevel(320, 250, 320, 200), "CRITICAL");
  });

  it("uses 80% of warning when nearWarningCm is omitted", () => {
    assert.equal(statusForLevel(200, 250, 320), "NEAR_WARNING");
    assert.equal(statusForLevel(199, 250, 320), "NORMAL");
  });

  it("rejects unordered thresholds", () => {
    assert.equal(validateThresholdOrder(200, 250, 320), null);
    assert.match(
      validateThresholdOrder(250, 250, 320) ?? "",
      /nearWarningCm/,
    );
    assert.match(validateThresholdOrder(200, 320, 250) ?? "", /nearWarningCm/);
  });

  it("labels NEAR_WARNING as Near warning", () => {
    assert.equal(statusLabel("NEAR_WARNING"), "Near warning");
    assert.equal(eventHeadline("NEAR_WARNING"), "NEAR WARNING");
  });
});

describe("parseAlertChannels", () => {
  it("defaults to telegram and sms when unset", () => {
    const unset = parseAlertChannels(undefined);
    assert.equal(unset.has("telegram"), true);
    assert.equal(unset.has("sms"), true);
    assert.equal(unset.has("whatsapp"), false);
  });

  it("parses comma lists and aliases", () => {
    const set = parseAlertChannels("telegram, sms, whatsapp");
    assert.equal(set.has("telegram"), true);
    assert.equal(set.has("sms"), true);
    assert.equal(set.has("whatsapp"), true);
    const aliases = parseAlertChannels("tg+semaphore+wa");
    assert.equal(aliases.has("telegram"), true);
    assert.equal(aliases.has("sms"), true);
    assert.equal(aliases.has("whatsapp"), true);
  });

  it("treats none as empty", () => {
    assert.equal(parseAlertChannels("none").size, 0);
  });
});

describe("formatManilaDateTime", () => {
  it("converts UTC to Asia/Manila PHT", () => {
    assert.equal(
      formatManilaDateTime(new Date("2026-12-13T05:00:00.000Z")),
      "2026-12-13 13:00:00 PHT",
    );
  });
});

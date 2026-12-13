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
  smsEventLabel,
  statusEmoji,
} from "./payload";
import { toSemaphoreNumber } from "./semaphore";
import { detectAlertEvent, detectAlertEvents } from "./transitions";
import {
  DEFAULT_THRESHOLDS,
  deriveThresholdsFromLegacy,
  statusForLevel,
  statusForLevelWithHysteresis,
  statusLabel,
  validateThresholdOrder,
} from "@/lib/thresholds";

const params = {
  deviceName: "Roxas River Gauge",
  waterLevelCm: 255.5,
  status: "WARNING_2" as const,
  thresholdCm: 250,
  recordedAt: new Date("2026-12-13T05:00:00.000Z"),
  location: "Panay River, Roxas City, Capiz",
  distanceCm: 144.5,
  dashboardUrl: "https://bantay.example",
};

describe("WhatsApp payload builder", () => {
  it("builds plain text with device, level, status, time", () => {
    const text = buildPlainTextAlert(params);
    assert.match(text, /WARNING LEVEL 2/);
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
    assert.equal(body[2].text, "WARNING LEVEL 2");
    assert.equal(body[3].text, "2026-12-13 05:00:00 UTC");
  });

  it("maps LEVEL_DOWN template status via direction", () => {
    const body = buildTemplateBodyParameters({
      ...params,
      status: "WARNING_1",
      direction: "down",
    });
    assert.equal(body[2].text, "DROPPED TO WARNING LEVEL 1");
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

  it("maps WARNING_1 / WARNING_3 in template status field", () => {
    assert.equal(
      buildTemplateBodyParameters({ ...params, status: "WARNING_1" })[2].text,
      "WARNING LEVEL 1",
    );
    assert.equal(
      buildTemplateBodyParameters({ ...params, status: "WARNING_3" })[2].text,
      "WARNING LEVEL 3",
    );
  });
});

describe("Telegram payload", () => {
  it("includes emoji, device, level, threshold, distance, Manila time, dashboard", () => {
    const text = buildTelegramAlert(params);
    assert.match(text, /🟠/);
    assert.match(text, /WARNING LEVEL 2/);
    assert.match(text, /Roxas River Gauge/);
    assert.match(text, /255\.5 cm/);
    assert.match(text, /Threshold: 250 cm/);
    assert.match(text, /Distance to surface: 144\.5 cm/);
    assert.match(text, /2026-12-13 13:00:00 PHT/);
    assert.match(text, /Dashboard: https:\/\/bantay\.example/);
  });

  it("uses level-specific emoji", () => {
    assert.equal(statusEmoji("WARNING_1"), "🟡");
    assert.equal(statusEmoji("WARNING_2"), "🟠");
    assert.equal(statusEmoji("WARNING_3"), "🟧");
    assert.equal(statusEmoji("CRITICAL"), "🔴");
    const text = buildTelegramAlert({ ...params, status: "WARNING_1" });
    assert.match(text, /WARNING LEVEL 1/);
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
    assert.match(text, /W2/);
    assert.match(text, /256cm/);
  });

  it("uses compact W1/W2/W3 labels", () => {
    assert.equal(smsEventLabel("WARNING_1"), "W1");
    assert.equal(smsEventLabel("WARNING_2"), "W2");
    assert.equal(smsEventLabel("WARNING_3"), "W3");
    assert.equal(smsEventLabel("CRITICAL"), "CRITICAL");
  });

  it("formats Philippine numbers as 639xx", () => {
    assert.equal(toSemaphoreNumber("+639171234567"), "639171234567");
    assert.equal(toSemaphoreNumber("09171234567"), "639171234567");
    assert.equal(toSemaphoreNumber("639171234567"), "639171234567");
  });
});

describe("detectAlertEvents", () => {
  it("fires WARNING_1 on NORMAL → WARNING_1", () => {
    const events = detectAlertEvents("NORMAL", "WARNING_1");
    assert.deepEqual(
      events.map((e) => e.thresholdType),
      ["WARNING_1"],
    );
  });

  it("fires every upward level crossed on a jump", () => {
    assert.deepEqual(
      detectAlertEvents("NORMAL", "WARNING_3").map((e) => e.thresholdType),
      ["WARNING_1", "WARNING_2", "WARNING_3"],
    );
    assert.deepEqual(
      detectAlertEvents("NORMAL", "CRITICAL").map((e) => e.thresholdType),
      ["WARNING_1", "WARNING_2", "WARNING_3", "CRITICAL"],
    );
    assert.deepEqual(
      detectAlertEvents("WARNING_1", "CRITICAL").map((e) => e.thresholdType),
      ["WARNING_2", "WARNING_3", "CRITICAL"],
    );
  });

  it("fires LEVEL_DOWN on a single-step drop", () => {
    const events = detectAlertEvents("WARNING_2", "WARNING_1");
    assert.equal(events.length, 1);
    assert.equal(events[0]!.thresholdType, "LEVEL_DOWN");
    assert.equal(events[0]!.level, "WARNING_1");
    assert.equal(events[0]!.direction, "down");
  });

  it("fires one LEVEL_DOWN naming destination on a multi-level drop", () => {
    const events = detectAlertEvents("CRITICAL", "WARNING_1");
    assert.equal(events.length, 1);
    assert.equal(events[0]!.thresholdType, "LEVEL_DOWN");
    assert.equal(events[0]!.level, "WARNING_1");
  });

  it("fires ALL_CLEAR on return to NORMAL", () => {
    assert.deepEqual(
      detectAlertEvents("WARNING_2", "NORMAL").map((e) => e.thresholdType),
      ["ALL_CLEAR"],
    );
    assert.deepEqual(
      detectAlertEvents("CRITICAL", "NORMAL").map((e) => e.thresholdType),
      ["ALL_CLEAR"],
    );
  });

  it("re-crossing the same step fires again (no cooldown in detector)", () => {
    assert.deepEqual(
      detectAlertEvents("WARNING_1", "WARNING_2").map((e) => e.thresholdType),
      ["WARNING_2"],
    );
    assert.deepEqual(
      detectAlertEvents("WARNING_2", "WARNING_1").map((e) => e.thresholdType),
      ["LEVEL_DOWN"],
    );
    assert.deepEqual(
      detectAlertEvents("WARNING_1", "WARNING_2").map((e) => e.thresholdType),
      ["WARNING_2"],
    );
  });

  it("does not fire when status unchanged", () => {
    assert.deepEqual(detectAlertEvents("WARNING_2", "WARNING_2"), []);
  });

  it("detectAlertEvent returns the last event type for compatibility", () => {
    assert.equal(detectAlertEvent("NORMAL", "CRITICAL"), "CRITICAL");
    assert.equal(detectAlertEvent("CRITICAL", "WARNING_2"), "LEVEL_DOWN");
    assert.equal(detectAlertEvent("WARNING_1", "WARNING_1"), null);
  });
});

describe("downward / LEVEL_DOWN payloads", () => {
  it("Telegram uses dropped-to headline and down emoji", () => {
    const text = buildTelegramAlert({
      ...params,
      status: "WARNING_1",
      thresholdCm: 200,
      waterLevelCm: 210,
      direction: "down",
    });
    assert.match(text, /⬇️/);
    assert.match(text, /DROPPED TO WARNING LEVEL 1/);
    assert.match(text, /Water level now: 210\.0 cm/);
  });

  it("SMS DOWN label stays under 160 and avoids TEST prefix", () => {
    const text = buildSmsAlert({
      ...params,
      status: "WARNING_1",
      thresholdCm: 200,
      waterLevelCm: 210,
      direction: "down",
    });
    assert.ok(text.length <= 160);
    assert.match(text, /^Bantay Ilog DOWN W1/);
    assert.equal(text.slice(0, 4).toUpperCase() === "TEST", false);
  });
});

describe("thresholds", () => {
  const t = DEFAULT_THRESHOLDS;

  it("derives leveled thresholds from legacy warning/critical", () => {
    const derived = deriveThresholdsFromLegacy(250, 320);
    assert.equal(derived.warning1Cm, 200);
    assert.equal(derived.warning2Cm, 250);
    assert.equal(derived.warning3Cm, 285);
    assert.equal(derived.criticalCm, 320);
  });

  it("classifies WARNING_1 / 2 / 3 / CRITICAL bands", () => {
    assert.equal(statusForLevel(199, t), "NORMAL");
    assert.equal(statusForLevel(200, t), "WARNING_1");
    assert.equal(statusForLevel(249.9, t), "WARNING_1");
    assert.equal(statusForLevel(250, t), "WARNING_2");
    assert.equal(statusForLevel(284.9, t), "WARNING_2");
    assert.equal(statusForLevel(285, t), "WARNING_3");
    assert.equal(statusForLevel(319.9, t), "WARNING_3");
    assert.equal(statusForLevel(320, t), "CRITICAL");
  });

  it("rejects unordered thresholds", () => {
    assert.equal(validateThresholdOrder(200, 250, 285, 320), null);
    assert.match(
      validateThresholdOrder(250, 250, 285, 320) ?? "",
      /warning1Cm/,
    );
    assert.match(
      validateThresholdOrder(200, 285, 250, 320) ?? "",
      /warning1Cm/,
    );
  });

  it("labels warning levels for UI", () => {
    assert.equal(statusLabel("WARNING_1"), "Warning Level 1");
    assert.equal(statusLabel("WARNING_2"), "Warning Level 2");
    assert.equal(statusLabel("WARNING_3"), "Warning Level 3");
    assert.equal(statusLabel("LEVEL_DOWN"), "Level down");
    assert.equal(eventHeadline("WARNING_1"), "WARNING LEVEL 1");
    assert.equal(eventHeadline("CRITICAL"), "CRITICAL");
    assert.equal(
      eventHeadline("WARNING_2", "down"),
      "DROPPED TO WARNING LEVEL 2",
    );
  });

  it("applies optional downward hysteresis", () => {
    const t = DEFAULT_THRESHOLDS;
    // At 249 with previous WARNING_2 and hysteresis 2 → stay WARNING_2
    assert.equal(
      statusForLevelWithHysteresis(249, t, "WARNING_2", 2),
      "WARNING_2",
    );
    // Below 250-2=248 → drop to WARNING_1
    assert.equal(
      statusForLevelWithHysteresis(247.9, t, "WARNING_2", 2),
      "WARNING_1",
    );
    // Upward still immediate
    assert.equal(
      statusForLevelWithHysteresis(250, t, "WARNING_1", 2),
      "WARNING_2",
    );
    // hysteresis 0 = off
    assert.equal(
      statusForLevelWithHysteresis(249, t, "WARNING_2", 0),
      "WARNING_1",
    );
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

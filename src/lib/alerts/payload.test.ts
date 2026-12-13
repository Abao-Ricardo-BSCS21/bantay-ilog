import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildPlainTextAlert,
  buildTemplateBodyParameters,
  buildWhatsAppTemplatePayload,
  buildWhatsAppTextPayload,
} from "./payload";
import { detectAlertEvent } from "./transitions";

describe("WhatsApp payload builder", () => {
  const params = {
    deviceName: "Roxas River Gauge",
    waterLevelCm: 255.5,
    status: "WARNING" as const,
    thresholdCm: 250,
    recordedAt: new Date("2026-12-13T05:00:00.000Z"),
    location: "Panay River, Roxas City, Capiz",
  };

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
    const text = buildPlainTextAlert({ ...params, status: "ALL_CLEAR", waterLevelCm: 200 });
    assert.match(text, /ALL CLEAR/);
    assert.match(text, /200\.0 cm/);
  });
});

describe("detectAlertEvent", () => {
  it("fires WARNING on NORMAL → WARNING", () => {
    assert.equal(detectAlertEvent("NORMAL", "WARNING"), "WARNING");
  });
  it("fires CRITICAL on WARNING → CRITICAL", () => {
    assert.equal(detectAlertEvent("WARNING", "CRITICAL"), "CRITICAL");
  });
  it("fires ALL_CLEAR on WARNING → NORMAL when enabled", () => {
    assert.equal(detectAlertEvent("WARNING", "NORMAL"), "ALL_CLEAR");
  });
  it("does not fire when status unchanged", () => {
    assert.equal(detectAlertEvent("WARNING", "WARNING"), null);
  });
});

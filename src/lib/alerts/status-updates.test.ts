import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildTelegramOfflineNotice,
  buildTelegramOnlineNotice,
  buildTelegramStatusUpdate,
  classifyLevelTrend,
  isStatusUpdateIntervalDue,
  meetsStatusUpdateMinLevel,
  statusUpdateEmoji,
  statusUpdateLabel,
  telegramStatusUpdatesGloballyEnabled,
  trendArrow,
} from "./status-updates";
import { buildTelegramTextPayload } from "./telegram";

describe("status update interval", () => {
  const now = new Date("2026-12-13T12:00:00.000Z");

  it("is due when never sent", () => {
    assert.equal(isStatusUpdateIntervalDue(null, 1, now), true);
    assert.equal(isStatusUpdateIntervalDue(undefined, 5, now), true);
  });

  it("is due when interval has elapsed", () => {
    const last = new Date("2026-12-13T11:58:00.000Z"); // 2 min ago
    assert.equal(isStatusUpdateIntervalDue(last, 1, now), true);
    assert.equal(isStatusUpdateIntervalDue(last, 2, now), true);
  });

  it("is not due inside the interval", () => {
    const last = new Date("2026-12-13T11:59:30.000Z"); // 30s ago
    assert.equal(isStatusUpdateIntervalDue(last, 1, now), false);
  });

  it("clamps invalid intervals to 1–1440", () => {
    // 0 → treated as 1 minute; 30s ago is not due
    const recent = new Date("2026-12-13T11:59:30.000Z");
    assert.equal(isStatusUpdateIntervalDue(recent, 0, now), false);
    // Huge interval clamps to 1440 minutes (1 day); 12h ago is not due
    assert.equal(
      isStatusUpdateIntervalDue(
        new Date("2026-12-13T00:00:00.000Z"),
        99999,
        now,
      ),
      false,
    );
    // Exactly 1440 minutes ago with max interval is due
    assert.equal(
      isStatusUpdateIntervalDue(
        new Date("2026-12-12T12:00:00.000Z"),
        1440,
        now,
      ),
      true,
    );
  });
});

describe("status update min level", () => {
  it("NORMAL min means always send", () => {
    assert.equal(meetsStatusUpdateMinLevel("NORMAL", "NORMAL"), true);
    assert.equal(meetsStatusUpdateMinLevel("WARNING_1", "NORMAL"), true);
    assert.equal(meetsStatusUpdateMinLevel("CRITICAL", "NORMAL"), true);
  });

  it("filters below the configured band", () => {
    assert.equal(meetsStatusUpdateMinLevel("NORMAL", "WARNING_1"), false);
    assert.equal(meetsStatusUpdateMinLevel("WARNING_1", "WARNING_2"), false);
    assert.equal(meetsStatusUpdateMinLevel("WARNING_2", "WARNING_2"), true);
    assert.equal(meetsStatusUpdateMinLevel("WARNING_3", "WARNING_2"), true);
    assert.equal(meetsStatusUpdateMinLevel("CRITICAL", "CRITICAL"), true);
    assert.equal(meetsStatusUpdateMinLevel("WARNING_3", "CRITICAL"), false);
  });
});

describe("trend / delta", () => {
  it("classifies rising / falling / steady", () => {
    assert.equal(classifyLevelTrend(1.2), "rising");
    assert.equal(classifyLevelTrend(-0.8), "falling");
    assert.equal(classifyLevelTrend(0.2), "steady");
    assert.equal(classifyLevelTrend(-0.4), "steady");
    assert.equal(classifyLevelTrend(0), "steady");
  });

  it("maps arrows", () => {
    assert.equal(trendArrow("rising"), "⬆️");
    assert.equal(trendArrow("falling"), "⬇️");
    assert.equal(trendArrow("steady"), "➡️");
  });
});

describe("status update message formatting", () => {
  const recordedAt = new Date("2026-12-13T05:00:00.000Z");

  it("formats a compact Normal status with green emoji and silent-friendly content", () => {
    const text = buildTelegramStatusUpdate({
      deviceName: "Roxas River Gauge",
      status: "NORMAL",
      waterLevelCm: 180.5,
      distanceCm: 219.5,
      deltaCm: 0.2,
      trend: "steady",
      recordedAt,
      location: "Panay River",
    });
    assert.match(text, /🟢/);
    assert.match(text, /Normal/);
    assert.match(text, /Roxas River Gauge/);
    assert.match(text, /Water: 180\.5 cm ➡️ \+0\.2 cm/);
    assert.match(text, /Distance: 219\.5 cm/);
    assert.match(text, /2026-12-13 13:00:00 PHT/);
    assert.equal(statusUpdateEmoji("NORMAL"), "🟢");
    assert.equal(statusUpdateLabel("NORMAL"), "Normal");
  });

  it("formats W1 / W2 / W3 / Critical with rising delta", () => {
    const text = buildTelegramStatusUpdate({
      deviceName: "Roxas River Gauge",
      status: "WARNING_2",
      waterLevelCm: 255.5,
      distanceCm: 144.5,
      deltaCm: 3.2,
      trend: "rising",
      recordedAt,
    });
    assert.match(text, /🟠/);
    assert.match(text, /W2/);
    assert.match(text, /Warning Level 2/);
    assert.match(text, /Water: 255\.5 cm ⬆️ \+3\.2 cm/);
    assert.equal(statusUpdateLabel("WARNING_1"), "W1");
    assert.equal(statusUpdateLabel("WARNING_3"), "W3");
    assert.equal(statusUpdateLabel("CRITICAL"), "Critical");
  });

  it("formats offline and back-online notices", () => {
    const offline = buildTelegramOfflineNotice({
      deviceName: "Roxas River Gauge",
      offlineMinutes: 15,
      lastSeenAt: new Date("2026-12-13T04:40:00.000Z"),
      at: recordedAt,
    });
    assert.match(offline, /Device offline/);
    assert.match(offline, /≥ 15 min/);
    assert.match(offline, /Last seen: 2026-12-13 12:40:00 PHT/);

    const online = buildTelegramOnlineNotice({
      deviceName: "Roxas River Gauge",
      waterLevelCm: 190,
      status: "NORMAL",
      recordedAt,
    });
    assert.match(online, /back online/);
    assert.match(online, /190\.0 cm/);
  });

  it("sets disable_notification on Telegram payload when requested", () => {
    const silent = buildTelegramTextPayload("123", "hello", {
      disableNotification: true,
    });
    assert.equal(silent.disable_notification, true);
    const loud = buildTelegramTextPayload("123", "hello");
    assert.equal("disable_notification" in loud, false);
  });
});

describe("TELEGRAM_STATUS_UPDATES env", () => {
  it("defaults to enabled and respects false", () => {
    const prev = process.env.TELEGRAM_STATUS_UPDATES;
    try {
      delete process.env.TELEGRAM_STATUS_UPDATES;
      assert.equal(telegramStatusUpdatesGloballyEnabled(), true);
      process.env.TELEGRAM_STATUS_UPDATES = "false";
      assert.equal(telegramStatusUpdatesGloballyEnabled(), false);
      process.env.TELEGRAM_STATUS_UPDATES = "true";
      assert.equal(telegramStatusUpdatesGloballyEnabled(), true);
    } finally {
      if (prev === undefined) delete process.env.TELEGRAM_STATUS_UPDATES;
      else process.env.TELEGRAM_STATUS_UPDATES = prev;
    }
  });
});

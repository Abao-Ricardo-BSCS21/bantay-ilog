#!/usr/bin/env node
/**
 * Simulate an ESP32 posting readings so the dashboard / alert dry-run
 * path can be demoed without hardware.
 *
 * By default the device ONLY posts readings. Server sends Telegram / SMS
 * on threshold crossings (device smsEnabled ingest is false).
 *
 * Usage:
 *   DEVICE_KEY=blk_... npm run simulate
 *   SURGE=1 DEVICE_KEY=blk_... npm run simulate   # force a WARNING_2 crossing quickly
 */
const BASE_URL = process.env.BASE_URL ?? "http://localhost:3000";
const DEVICE_ID = process.env.DEVICE_ID ?? "capiz-roxas-01";
const DEVICE_KEY = process.env.DEVICE_KEY;
const INTERVAL_MS = Number(process.env.INTERVAL_MS ?? 5000);
const MOUNTING_CM = Number(process.env.MOUNTING_CM ?? 400);
const SURGE = ["1", "true", "yes"].includes(
  (process.env.SURGE ?? "").toLowerCase(),
);

if (!DEVICE_KEY) {
  console.error(
    "Set DEVICE_KEY to the device API key (from seed output or Settings).",
  );
  process.exit(1);
}

let t = 0;
let warning1Cm = 200;
let warning2Cm = 250;
let warning3Cm = 285;
let criticalCm = 320;
let smsEnabled = false;

async function pullConfig() {
  const res = await fetch(`${BASE_URL}/api/config`, {
    headers: { "X-Device-Key": DEVICE_KEY },
  });
  const json = await res.json();
  if (res.ok) {
    warning1Cm = json.warning1Cm ?? warning1Cm;
    warning2Cm = json.warning2Cm ?? warning2Cm;
    warning3Cm = json.warning3Cm ?? warning3Cm;
    criticalCm = json.criticalCm ?? criticalCm;
    smsEnabled = Boolean(json.smsEnabled);
  }
  console.log("Config pull:", res.status, JSON.stringify(json));
  if (!smsEnabled) {
    console.log(
      "Device SMS ingest off — simulator will not POST /api/alerts (server Telegram/SMS handles alerts).",
    );
  }
}

async function postReading(waterLevelCm) {
  const distanceCm = Math.round((MOUNTING_CM - waterLevelCm) * 10) / 10;
  const batteryV = Math.round((12.6 - (t % 100) * 0.01) * 100) / 100;
  const signalRssi = -60 - Math.floor(Math.random() * 20);

  const payload = {
    deviceId: DEVICE_ID,
    distanceCm,
    waterLevelCm,
    batteryV,
    signalRssi,
  };

  const res = await fetch(`${BASE_URL}/api/readings`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Device-Key": DEVICE_KEY,
    },
    body: JSON.stringify(payload),
  });

  const body = await res.json().catch(() => ({}));
  console.log(
    new Date().toISOString(),
    res.status,
    `level=${waterLevelCm}cm`,
    body.status ?? "",
    body.alertEvent ? `event=${body.alertEvent}` : "",
    `alerts=${body.alertsCreated ?? 0}`,
    body.error ?? "ok",
  );
  return body;
}

async function tick() {
  t += 1;
  let waterLevelCm;
  if (SURGE && t <= 3) {
    // Start below W1, then jump to WARNING_2 to trigger server alerts
    waterLevelCm = t === 1 ? warning1Cm - 20 : warning2Cm + 5 + t;
  } else {
    const wave = Math.sin(t / 6) * 20;
    const surge = t % 40 > 30 ? (t % 40 - 30) * 8 : 0;
    waterLevelCm = Math.round((220 + wave + surge) * 10) / 10;
  }
  await postReading(waterLevelCm);
}

console.log(`Simulating ${DEVICE_ID} → ${BASE_URL} every ${INTERVAL_MS}ms`);
if (SURGE) console.log("SURGE mode: will cross warning level 2 quickly");
void criticalCm;
void warning3Cm;
await pullConfig();
await tick();
setInterval(() => {
  void tick();
}, INTERVAL_MS);

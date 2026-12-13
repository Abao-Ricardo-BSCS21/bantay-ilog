"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";

type Device = {
  id: string;
  deviceId: string;
  name: string;
  location: string | null;
  apiKeyPrefix: string;
  mountingHeightCm: number;
  warningCm: number;
  criticalCm: number;
  offlineMinutes: number;
  active: boolean;
  connectivity: { online: boolean };
  latestWaterLevelCm: number | null;
};

type Recipient = {
  id: string;
  phoneNumber: string;
  label: string | null;
  active: boolean;
  whatsappEnabled: boolean;
  smsEnabled: boolean;
};

type WhatsAppStatus = {
  channelEnabled: boolean;
  status: "configured" | "dry-run" | "missing" | "disabled";
  apiVersion: string;
  phoneNumberIdSet: boolean;
  tokenSet: boolean;
  dryRun: boolean;
  messageMode: "template" | "text";
  templateName: string | null;
  templateLang: string;
};

export function SettingsClient() {
  const [devices, setDevices] = useState<Device[]>([]);
  const [recipients, setRecipients] = useState<Recipient[]>([]);
  const [waStatus, setWaStatus] = useState<WhatsAppStatus | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [newKey, setNewKey] = useState<string | null>(null);
  const [phone, setPhone] = useState("");
  const [phoneLabel, setPhoneLabel] = useState("");
  const [whatsappEnabled, setWhatsappEnabled] = useState(true);
  const [testingWa, setTestingWa] = useState(false);
  const [newDevice, setNewDevice] = useState({
    deviceId: "",
    name: "",
    location: "",
  });

  const refresh = useCallback(async () => {
    const [dRes, rRes, wRes] = await Promise.all([
      fetch("/api/devices", { cache: "no-store" }),
      fetch("/api/recipients", { cache: "no-store" }),
      fetch("/api/whatsapp/status", { cache: "no-store" }),
    ]);
    const dJson = await dRes.json();
    const rJson = await rRes.json();
    const wJson = await wRes.json();
    if (dRes.ok) setDevices(dJson.devices);
    if (rRes.ok) setRecipients(rJson.recipients);
    if (wRes.ok) setWaStatus(wJson);
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  async function saveDevice(device: Device, e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const res = await fetch(`/api/devices/${device.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: String(form.get("name") || device.name),
        location: String(form.get("location") || "") || null,
        mountingHeightCm: Number(form.get("mountingHeightCm")),
        warningCm: Number(form.get("warningCm")),
        criticalCm: Number(form.get("criticalCm")),
        offlineMinutes: Number(form.get("offlineMinutes")),
      }),
    });
    const json = await res.json();
    if (!res.ok) {
      setMessage(json.error ?? "Update failed");
      return;
    }
    setMessage("Device settings saved. Device can GET /api/config to sync.");
    await refresh();
  }

  async function rotateKey(id: string) {
    const res = await fetch(`/api/devices/${id}/rotate-key`, { method: "POST" });
    const json = await res.json();
    if (!res.ok) {
      setMessage(json.error ?? "Rotate failed");
      return;
    }
    setNewKey(json.apiKey);
    setMessage(`New API key for ${json.deviceId} — copy it now.`);
    await refresh();
  }

  async function createDevice(e: FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/devices", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(newDevice),
    });
    const json = await res.json();
    if (!res.ok) {
      setMessage(json.error ?? "Create failed");
      return;
    }
    setNewKey(json.apiKey);
    setMessage(`Created ${json.device.deviceId}. Copy the API key now.`);
    setNewDevice({ deviceId: "", name: "", location: "" });
    await refresh();
  }

  async function addRecipient(e: FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/recipients", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        phoneNumber: phone,
        label: phoneLabel || undefined,
        whatsappEnabled,
        smsEnabled: false,
      }),
    });
    const json = await res.json();
    if (!res.ok) {
      setMessage(json.error ?? "Could not add recipient");
      return;
    }
    setPhone("");
    setPhoneLabel("");
    setWhatsappEnabled(true);
    setMessage("WhatsApp recipient added.");
    await refresh();
  }

  async function toggleWhatsApp(id: string, enabled: boolean) {
    const res = await fetch(`/api/recipients/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ whatsappEnabled: enabled }),
    });
    if (!res.ok) {
      const json = await res.json();
      setMessage(json.error ?? "Update failed");
      return;
    }
    await refresh();
  }

  async function removeRecipient(id: string) {
    const res = await fetch(`/api/recipients/${id}`, { method: "DELETE" });
    if (!res.ok) {
      const json = await res.json();
      setMessage(json.error ?? "Delete failed");
      return;
    }
    setMessage("Recipient removed.");
    await refresh();
  }

  async function sendTestWhatsApp(recipientId?: string) {
    setTestingWa(true);
    try {
      const res = await fetch("/api/alerts/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(recipientId ? { recipientId } : {}),
      });
      const json = await res.json();
      if (!res.ok) {
        setMessage(json.error ?? "Test send failed");
        return;
      }
      setMessage(
        json.dryRun
          ? `Dry-run WhatsApp OK (${json.providerMessageId}). Check Alert history for payload.`
          : `WhatsApp test ${json.status}${json.providerMessageId ? ` · ${json.providerMessageId}` : ""}`,
      );
    } finally {
      setTestingWa(false);
    }
  }

  const statusLabel =
    waStatus?.status === "dry-run"
      ? "Dry-run (no Meta credentials needed)"
      : waStatus?.status === "configured"
        ? "Configured"
        : waStatus?.status === "missing"
          ? "Missing credentials"
          : "Unknown";

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-[family-name:var(--font-display)] text-3xl">
          Settings
        </h1>
        <p className="mt-1 text-[var(--text-muted)]">
          Thresholds, WhatsApp recipients, and device API keys. Alerts are sent
          by the server (not SMS from the ESP32).
        </p>
      </div>

      {message ? (
        <div className="panel border-[var(--brand)]/30 p-4 text-sm">{message}</div>
      ) : null}

      {newKey ? (
        <div className="panel border-[var(--warning)]/40 bg-[rgba(224,162,58,0.08)] p-4">
          <div className="text-sm uppercase tracking-wider text-[var(--warning)]">
            One-time API key
          </div>
          <code className="mt-2 block break-all font-mono text-sm">{newKey}</code>
          <button
            type="button"
            className="btn btn-ghost mt-3"
            onClick={() => {
              void navigator.clipboard.writeText(newKey);
              setMessage("API key copied to clipboard.");
            }}
          >
            Copy key
          </button>
        </div>
      ) : null}

      <section className="panel space-y-4 p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-[family-name:var(--font-display)] text-xl">
              WhatsApp Cloud API
            </h2>
            <p className="mt-1 text-sm text-[var(--text-muted)]">
              Meta Business Cloud API status for server-side river alerts.
            </p>
          </div>
          <span
            className={`rounded-full border px-3 py-1 text-xs font-semibold ${
              waStatus?.status === "configured" || waStatus?.status === "dry-run"
                ? "border-[var(--normal)]/40 text-[var(--normal)]"
                : "border-[var(--warning)]/40 text-[var(--warning)]"
            }`}
          >
            {statusLabel}
          </span>
        </div>
        {waStatus ? (
          <dl className="grid gap-2 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-[var(--text-muted)]">Channel</dt>
              <dd>{waStatus.channelEnabled ? "whatsapp enabled" : "disabled"}</dd>
            </div>
            <div>
              <dt className="text-[var(--text-muted)]">Mode</dt>
              <dd>
                {waStatus.messageMode}
                {waStatus.templateName ? ` · ${waStatus.templateName}` : ""}
              </dd>
            </div>
            <div>
              <dt className="text-[var(--text-muted)]">API version</dt>
              <dd>{waStatus.apiVersion}</dd>
            </div>
            <div>
              <dt className="text-[var(--text-muted)]">Credentials</dt>
              <dd>
                token {waStatus.tokenSet ? "set" : "missing"} · phone number id{" "}
                {waStatus.phoneNumberIdSet ? "set" : "missing"}
              </dd>
            </div>
          </dl>
        ) : (
          <p className="text-sm text-[var(--text-muted)]">Loading status…</p>
        )}
        <button
          type="button"
          className="btn btn-primary"
          disabled={testingWa}
          onClick={() => void sendTestWhatsApp()}
        >
          {testingWa ? "Sending…" : "Send test WhatsApp message"}
        </button>
      </section>

      <section className="space-y-4">
        <h2 className="font-[family-name:var(--font-display)] text-xl">
          Devices
        </h2>
        {devices.map((device) => (
          <form
            key={device.id}
            className="panel grid gap-3 p-5 sm:grid-cols-2"
            onSubmit={(e) => void saveDevice(device, e)}
          >
            <Field label="Name" name="name" defaultValue={device.name} />
            <Field
              label="Public device ID"
              name="deviceId"
              defaultValue={device.deviceId}
              disabled
            />
            <Field
              label="Location"
              name="location"
              defaultValue={device.location ?? ""}
            />
            <Field
              label="API key prefix"
              name="apiKeyPrefix"
              defaultValue={device.apiKeyPrefix}
              disabled
            />
            <Field
              label="Mounting height (cm)"
              name="mountingHeightCm"
              type="number"
              step="0.1"
              defaultValue={String(device.mountingHeightCm)}
            />
            <Field
              label="Offline after (minutes)"
              name="offlineMinutes"
              type="number"
              defaultValue={String(device.offlineMinutes)}
            />
            <Field
              label="Warning threshold (cm)"
              name="warningCm"
              type="number"
              step="0.1"
              defaultValue={String(device.warningCm)}
            />
            <Field
              label="Critical threshold (cm)"
              name="criticalCm"
              type="number"
              step="0.1"
              defaultValue={String(device.criticalCm)}
            />
            <div className="sm:col-span-2 flex flex-wrap gap-2">
              <button type="submit" className="btn btn-primary">
                Save thresholds
              </button>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => void rotateKey(device.id)}
              >
                Rotate API key
              </button>
            </div>
          </form>
        ))}

        <form
          className="panel grid gap-3 p-5 sm:grid-cols-3"
          onSubmit={(e) => void createDevice(e)}
        >
          <h3 className="sm:col-span-3 font-semibold">Add device</h3>
          <input
            className="input"
            placeholder="deviceId"
            value={newDevice.deviceId}
            onChange={(e) =>
              setNewDevice((s) => ({ ...s, deviceId: e.target.value }))
            }
            required
          />
          <input
            className="input"
            placeholder="Display name"
            value={newDevice.name}
            onChange={(e) =>
              setNewDevice((s) => ({ ...s, name: e.target.value }))
            }
            required
          />
          <input
            className="input"
            placeholder="Location"
            value={newDevice.location}
            onChange={(e) =>
              setNewDevice((s) => ({ ...s, location: e.target.value }))
            }
          />
          <button type="submit" className="btn btn-primary sm:col-span-3 sm:w-fit">
            Create device + API key
          </button>
        </form>
      </section>

      <section className="space-y-4">
        <h2 className="font-[family-name:var(--font-display)] text-xl">
          WhatsApp recipients
        </h2>
        <p className="text-sm text-[var(--text-muted)]">
          E.164 Philippine mobiles: +639XXXXXXXXX (09XXXXXXXXX accepted). These
          numbers receive server-side WhatsApp alerts on threshold crossings.
        </p>
        <ul className="panel divide-y divide-[var(--line)]">
          {recipients.map((r) => (
            <li
              key={r.id}
              className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
            >
              <div>
                <div className="font-mono">{r.phoneNumber}</div>
                <div className="text-sm text-[var(--text-muted)]">
                  {r.label ?? "No label"} · {r.active ? "active" : "inactive"} ·
                  WhatsApp {r.whatsappEnabled ? "on" : "off"}
                  {r.smsEnabled ? " · SMS on (legacy)" : ""}
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => void toggleWhatsApp(r.id, !r.whatsappEnabled)}
                >
                  {r.whatsappEnabled ? "Disable WhatsApp" : "Enable WhatsApp"}
                </button>
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => void sendTestWhatsApp(r.id)}
                >
                  Test
                </button>
                <button
                  type="button"
                  className="btn btn-danger"
                  onClick={() => void removeRecipient(r.id)}
                >
                  Remove
                </button>
              </div>
            </li>
          ))}
        </ul>
        <form
          className="panel grid gap-3 p-5 sm:grid-cols-[1fr_1fr_auto_auto]"
          onSubmit={(e) => void addRecipient(e)}
        >
          <input
            className="input"
            placeholder="WhatsApp number +639171234567"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            required
          />
          <input
            className="input"
            placeholder="Label (optional)"
            value={phoneLabel}
            onChange={(e) => setPhoneLabel(e.target.value)}
          />
          <label className="flex items-center gap-2 text-sm text-[var(--text-muted)]">
            <input
              type="checkbox"
              checked={whatsappEnabled}
              onChange={(e) => setWhatsappEnabled(e.target.checked)}
            />
            WhatsApp
          </label>
          <button type="submit" className="btn btn-primary">
            Add number
          </button>
        </form>
      </section>
    </div>
  );
}

function Field({
  label,
  name,
  defaultValue,
  type = "text",
  step,
  disabled,
}: {
  label: string;
  name: string;
  defaultValue: string;
  type?: string;
  step?: string;
  disabled?: boolean;
}) {
  return (
    <label className="block text-sm">
      <span className="mb-1.5 block text-[var(--text-muted)]">{label}</span>
      <input
        className="input"
        name={name}
        type={type}
        step={step}
        defaultValue={defaultValue}
        disabled={disabled}
      />
    </label>
  );
}

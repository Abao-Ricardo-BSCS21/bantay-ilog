"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";

type StatusUpdateMinLevel =
  | "NORMAL"
  | "WARNING_1"
  | "WARNING_2"
  | "WARNING_3"
  | "CRITICAL";

type Device = {
  id: string;
  deviceId: string;
  name: string;
  location: string | null;
  apiKeyPrefix: string;
  mountingHeightCm: number;
  warning1Cm: number;
  warning2Cm: number;
  warning3Cm: number;
  criticalCm: number;
  offlineMinutes: number;
  statusUpdatesEnabled: boolean;
  statusUpdateIntervalMinutes: number;
  statusUpdateMinLevel: StatusUpdateMinLevel;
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

type ChannelStatus = "configured" | "dry-run" | "missing" | "disabled";

type AlertsStatus = {
  channels: string[];
  telegram: {
    channelEnabled: boolean;
    status: ChannelStatus;
    botTokenSet: boolean;
    chatIdCount: number;
    dryRun: boolean;
  };
  sms: {
    channelEnabled: boolean;
    status: ChannelStatus;
    apiKeySet: boolean;
    senderNameSet: boolean;
    dryRun: boolean;
    activeRecipientCount: number;
    deviceIngest: boolean;
  };
  whatsapp: {
    channelEnabled: boolean;
    status: ChannelStatus;
    apiVersion: string;
    phoneNumberIdSet: boolean;
    tokenSet: boolean;
    dryRun: boolean;
    messageMode: "template" | "text";
    templateName: string | null;
    templateLang: string;
    activeRecipientCount: number;
  };
};

type TestChannel = "telegram" | "sms" | "whatsapp";

export function SettingsClient() {
  const [devices, setDevices] = useState<Device[]>([]);
  const [recipients, setRecipients] = useState<Recipient[]>([]);
  const [alertsStatus, setAlertsStatus] = useState<AlertsStatus | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [newKey, setNewKey] = useState<string | null>(null);
  const [phone, setPhone] = useState("");
  const [phoneLabel, setPhoneLabel] = useState("");
  const [whatsappEnabled, setWhatsappEnabled] = useState(true);
  const [smsEnabled, setSmsEnabled] = useState(true);
  const [testing, setTesting] = useState<TestChannel | null>(null);
  const [newDevice, setNewDevice] = useState({
    deviceId: "",
    name: "",
    location: "",
  });

  const refresh = useCallback(async () => {
    const [dRes, rRes, aRes] = await Promise.all([
      fetch("/api/devices", { cache: "no-store" }),
      fetch("/api/recipients", { cache: "no-store" }),
      fetch("/api/alerts/status", { cache: "no-store" }),
    ]);
    const dJson = await dRes.json();
    const rJson = await rRes.json();
    const aJson = await aRes.json();
    if (dRes.ok) setDevices(dJson.devices);
    if (rRes.ok) setRecipients(rJson.recipients);
    if (aRes.ok) setAlertsStatus(aJson);
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  async function saveDevice(device: Device, e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const warning1Cm = Number(form.get("warning1Cm"));
    const warning2Cm = Number(form.get("warning2Cm"));
    const warning3Cm = Number(form.get("warning3Cm"));
    const criticalCm = Number(form.get("criticalCm"));

    if (
      !(
        warning1Cm < warning2Cm &&
        warning2Cm < warning3Cm &&
        warning3Cm < criticalCm
      )
    ) {
      setMessage(
        "warning1Cm < warning2Cm < warning3Cm < criticalCm is required",
      );
      return;
    }

    const res = await fetch(`/api/devices/${device.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: String(form.get("name") || device.name),
        location: String(form.get("location") || "") || null,
        mountingHeightCm: Number(form.get("mountingHeightCm")),
        warning1Cm,
        warning2Cm,
        warning3Cm,
        criticalCm,
        offlineMinutes: Number(form.get("offlineMinutes")),
        statusUpdatesEnabled: form.get("statusUpdatesEnabled") === "on",
        statusUpdateIntervalMinutes: Number(
          form.get("statusUpdateIntervalMinutes"),
        ),
        statusUpdateMinLevel: String(
          form.get("statusUpdateMinLevel") || "NORMAL",
        ) as StatusUpdateMinLevel,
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
        smsEnabled,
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
    setSmsEnabled(true);
    setMessage("Recipient added.");
    await refresh();
  }

  async function patchRecipient(
    id: string,
    data: { whatsappEnabled?: boolean; smsEnabled?: boolean },
  ) {
    const res = await fetch(`/api/recipients/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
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

  async function sendTestAlert(channel: TestChannel, recipientId?: string) {
    setTesting(channel);
    try {
      const res = await fetch("/api/alerts/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(recipientId ? { channel, recipientId } : { channel }),
      });
      const json = await res.json();
      if (!res.ok) {
        setMessage(json.error ?? "Test send failed");
        return;
      }
      const label =
        channel === "sms"
          ? "SMS"
          : channel === "telegram"
            ? "Telegram"
            : "WhatsApp";
      setMessage(
        json.dryRun
          ? `Dry-run ${label} OK (${json.providerMessageId}). Check Alert history for payload.`
          : `${label} test ${json.status}${json.providerMessageId ? ` · ${json.providerMessageId}` : ""}`,
      );
    } finally {
      setTesting(null);
    }
  }

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-[family-name:var(--font-display)] text-3xl">
          Settings
        </h1>
        <p className="mt-1 text-[var(--text-muted)]">
          Thresholds, alert channels, recipients, and device API keys. Alerts are
          sent by the server when the water level steps up.
        </p>
      </div>

      {message ? (
        <div className="panel border-[var(--brand)]/30 p-4 text-sm">{message}</div>
      ) : null}

      {newKey ? (
        <div className="panel border-[var(--warning-2)]/40 bg-[rgba(224,162,58,0.08)] p-4">
          <div className="text-sm uppercase tracking-wider text-[var(--warning-2)]">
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

      <section className="space-y-4">
        <div>
          <h2 className="font-[family-name:var(--font-display)] text-xl">
            Alert channels
          </h2>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            Selected via{" "}
            <code className="font-mono text-xs">ALERT_CHANNELS</code>
            {alertsStatus
              ? `: ${alertsStatus.channels.length ? alertsStatus.channels.join(", ") : "none"}`
              : ""}
            . Secrets are never shown here.
          </p>
        </div>
        <div className="grid gap-4 lg:grid-cols-3">
          <ChannelCard
            title="Telegram"
            status={alertsStatus?.telegram.status ?? "missing"}
            enabled={alertsStatus?.telegram.channelEnabled ?? false}
            lines={
              alertsStatus
                ? [
                    `Bot token ${alertsStatus.telegram.botTokenSet ? "set" : "missing"}`,
                    `${alertsStatus.telegram.chatIdCount} chat id(s)`,
                    alertsStatus.telegram.dryRun ? "Dry-run on" : "Live send",
                  ]
                : ["Loading…"]
            }
            testing={testing === "telegram"}
            onTest={() => void sendTestAlert("telegram")}
          />
          <ChannelCard
            title="SMS (Semaphore)"
            status={alertsStatus?.sms.status ?? "missing"}
            enabled={alertsStatus?.sms.channelEnabled ?? false}
            lines={
              alertsStatus
                ? [
                    `API key ${alertsStatus.sms.apiKeySet ? "set" : "missing"}`,
                    `Sender name ${alertsStatus.sms.senderNameSet ? "set" : "not set"}`,
                    `${alertsStatus.sms.activeRecipientCount} SMS recipient(s)`,
                    alertsStatus.sms.dryRun ? "Dry-run on" : "Live send",
                  ]
                : ["Loading…"]
            }
            testing={testing === "sms"}
            onTest={() => void sendTestAlert("sms")}
          />
          <ChannelCard
            title="WhatsApp"
            status={alertsStatus?.whatsapp.status ?? "missing"}
            enabled={alertsStatus?.whatsapp.channelEnabled ?? false}
            lines={
              alertsStatus
                ? [
                    `token ${alertsStatus.whatsapp.tokenSet ? "set" : "missing"} · phone id ${alertsStatus.whatsapp.phoneNumberIdSet ? "set" : "missing"}`,
                    `${alertsStatus.whatsapp.messageMode}${alertsStatus.whatsapp.templateName ? ` · ${alertsStatus.whatsapp.templateName}` : ""}`,
                    `${alertsStatus.whatsapp.activeRecipientCount} WhatsApp recipient(s)`,
                    alertsStatus.whatsapp.dryRun ? "Dry-run on" : "Live send",
                  ]
                : ["Loading…"]
            }
            testing={testing === "whatsapp"}
            onTest={() => void sendTestAlert("whatsapp")}
          />
        </div>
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
              label="Warning Level 1 (cm)"
              name="warning1Cm"
              type="number"
              step="0.1"
              defaultValue={String(device.warning1Cm)}
            />
            <Field
              label="Warning Level 2 (cm)"
              name="warning2Cm"
              type="number"
              step="0.1"
              defaultValue={String(device.warning2Cm)}
            />
            <Field
              label="Warning Level 3 (cm)"
              name="warning3Cm"
              type="number"
              step="0.1"
              defaultValue={String(device.warning3Cm)}
            />
            <Field
              label="Critical threshold (cm)"
              name="criticalCm"
              type="number"
              step="0.1"
              defaultValue={String(device.criticalCm)}
            />
            <p className="sm:col-span-2 text-xs text-[var(--text-muted)]">
              Order required: Warning L1 &lt; L2 &lt; L3 &lt; Critical.
            </p>
            <div className="sm:col-span-2 border-t border-[var(--line)] pt-3">
              <h3 className="mb-2 text-sm font-semibold">
                Telegram periodic status
              </h3>
              <p className="mb-3 text-xs text-[var(--text-muted)]">
                Compact Telegram-only updates (never SMS/WhatsApp). Normal
                updates are silent; W1+ notify. Does not flood Alert history.
                Set <code>TELEGRAM_STATUS_UPDATES=false</code> to disable
                globally.
              </p>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    name="statusUpdatesEnabled"
                    defaultChecked={device.statusUpdatesEnabled !== false}
                  />
                  Enable status updates
                </label>
                <Field
                  label="Interval (minutes)"
                  name="statusUpdateIntervalMinutes"
                  type="number"
                  defaultValue={String(
                    device.statusUpdateIntervalMinutes ?? 1,
                  )}
                />
                <label className="block text-sm sm:col-span-2">
                  <span className="mb-1.5 block text-[var(--text-muted)]">
                    Minimum level to send
                  </span>
                  <select
                    className="input"
                    name="statusUpdateMinLevel"
                    defaultValue={device.statusUpdateMinLevel ?? "NORMAL"}
                  >
                    <option value="NORMAL">Normal (always)</option>
                    <option value="WARNING_1">Warning Level 1+</option>
                    <option value="WARNING_2">Warning Level 2+</option>
                    <option value="WARNING_3">Warning Level 3+</option>
                    <option value="CRITICAL">Critical only</option>
                  </select>
                </label>
              </div>
            </div>
            <div className="sm:col-span-2 flex flex-wrap gap-2">
              <button type="submit" className="btn btn-primary">
                Save device settings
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
          Recipients
        </h2>
        <p className="text-sm text-[var(--text-muted)]">
          E.164 Philippine mobiles: +639XXXXXXXXX (09XXXXXXXXX accepted). Toggle
          SMS and WhatsApp per number. Telegram uses{" "}
          <code className="font-mono text-xs">TELEGRAM_CHAT_IDS</code>, not this
          list.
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
                  SMS {r.smsEnabled ? "on" : "off"} · WhatsApp{" "}
                  {r.whatsappEnabled ? "on" : "off"}
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() =>
                    void patchRecipient(r.id, { smsEnabled: !r.smsEnabled })
                  }
                >
                  {r.smsEnabled ? "Disable SMS" : "Enable SMS"}
                </button>
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() =>
                    void patchRecipient(r.id, {
                      whatsappEnabled: !r.whatsappEnabled,
                    })
                  }
                >
                  {r.whatsappEnabled ? "Disable WhatsApp" : "Enable WhatsApp"}
                </button>
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => void sendTestAlert("sms", r.id)}
                >
                  Test SMS
                </button>
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => void sendTestAlert("whatsapp", r.id)}
                >
                  Test WhatsApp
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
          className="panel grid gap-3 p-5 sm:grid-cols-[1fr_1fr_auto_auto_auto]"
          onSubmit={(e) => void addRecipient(e)}
        >
          <input
            className="input"
            placeholder="Mobile +639171234567"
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
              checked={smsEnabled}
              onChange={(e) => setSmsEnabled(e.target.checked)}
            />
            SMS
          </label>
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

function ChannelCard({
  title,
  status,
  enabled,
  lines,
  testing,
  onTest,
}: {
  title: string;
  status: ChannelStatus;
  enabled: boolean;
  lines: string[];
  testing: boolean;
  onTest: () => void;
}) {
  const label =
    status === "dry-run"
      ? "Dry-run"
      : status === "configured"
        ? "Configured"
        : status === "disabled"
          ? "Disabled"
          : "Missing credentials";
  const ok = status === "configured" || status === "dry-run";
  return (
    <div className="panel flex flex-col gap-3 p-5">
      <div className="flex items-start justify-between gap-2">
        <h3 className="font-semibold">{title}</h3>
        <span
          className={`rounded-full border px-3 py-1 text-xs font-semibold ${
            ok
              ? "border-[var(--normal)]/40 text-[var(--normal)]"
              : "border-[var(--warning-2)]/40 text-[var(--warning-2)]"
          }`}
        >
          {label}
        </span>
      </div>
      <p className="text-xs text-[var(--text-muted)]">
        {enabled ? "In ALERT_CHANNELS" : "Not selected in ALERT_CHANNELS"}
      </p>
      <ul className="space-y-1 text-sm text-[var(--text-muted)]">
        {lines.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
      <button
        type="button"
        className="btn btn-primary mt-auto w-fit"
        disabled={testing || !enabled}
        onClick={onTest}
      >
        {testing ? "Sending…" : "Send test alert"}
      </button>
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
  hint,
}: {
  label: string;
  name: string;
  defaultValue: string;
  type?: string;
  step?: string;
  disabled?: boolean;
  hint?: string;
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
      {hint ? (
        <span className="mt-1 block text-xs text-[var(--text-muted)]">{hint}</span>
      ) : null}
    </label>
  );
}

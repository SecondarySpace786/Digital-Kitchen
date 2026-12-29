"use client";

import { useCallback, useEffect, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { imagePrice } from "@/lib/marketing/pricing";
import type { CapabilityStatus, MarketingStatus, StudioCaption, StudioImage } from "@/lib/marketing/studio";
import { marketingApi, newRequestId } from "./api";
import { card } from "./fields";
import { stateVariant } from "./GeminiIndicator";

interface ModelReport {
  imageModels: string[];
  textModels: string[];
  imageModelListed: boolean;
  textModelListed: boolean;
}

type Test = "connection" | "models" | "caption" | "image";

const when = (value: string | null) => (value ? new Date(value).toLocaleString() : "Never");

function Capability({ title, status }: { title: string; status: CapabilityStatus }) {
  return (
    <div className={card}>
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-bold text-zinc-900">{title}</p>
        <Badge variant={stateVariant(status.state)}>{status.state}</Badge>
      </div>
      <dl className="mt-2 space-y-1 text-[11px] text-zinc-500">
        {status.model !== "connection" && <div>Model: <code>{status.model}</code></div>}
        {status.model === "connection" && <div>Checks the key only. It does not generate anything.</div>}
        {status.usedModel && <div>Busy at the last request, so <code>{status.usedModel}</code> answered.</div>}
        <div>Last checked: {when(status.checkedAt)}</div>
        <div>Last success: {when(status.lastSuccessAt)}</div>
      </dl>
    </div>
  );
}

export function GeminiSettingsPanel() {
  const [status, setStatus] = useState<MarketingStatus | null>(null);
  const [busy, setBusy] = useState<Test | "refresh" | "">("");
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [models, setModels] = useState<ModelReport | null>(null);
  const [preview, setPreview] = useState("");
  const [confirm, setConfirm] = useState<"caption" | "image" | null>(null);

  const refresh = useCallback(
    () =>
      marketingApi<MarketingStatus>("status")
        .then(setStatus)
        .catch((error: Error) => setMessage({ ok: false, text: error.message })),
    [],
  );
  useEffect(() => void refresh(), [refresh]);

  const run = async (test: Test) => {
    setConfirm(null);
    setBusy(test);
    setMessage(null);
    setPreview("");
    try {
      if (test === "connection" || test === "models") {
        const report = await marketingApi<ModelReport>("status", { test: "connection" });
        if (test === "models") setModels(report);
        const listed = report.imageModelListed && report.textModelListed;
        setMessage({
          ok: listed,
          text: listed
            ? "The API key works and both configured models are listed. Listing does not prove they can generate."
            : "The API key works, but a configured model is not listed for it.",
        });
      } else if (test === "caption") {
        const reply = await marketingApi<StudioCaption>("status", { test, requestId: newRequestId(), confirmed: true });
        setPreview(reply.pack.instagram);
        setMessage({ ok: true, text: `Caption generation works (${reply.model}).` });
      } else {
        const reply = await marketingApi<StudioImage>("status", { test, requestId: newRequestId(), confirmed: true });
        setPreview(reply.imageUrl);
        setMessage({ ok: true, text: `Image generation works (${reply.model}).` });
      }
    } catch (error) {
      setMessage({ ok: false, text: (error as Error).message });
    } finally {
      setBusy("");
      await refresh();
    }
  };

  if (!status) {
    return message ? <p role="alert" className="text-xs text-rose-600">{message.text}</p> : <div className="h-64 animate-pulse rounded-2xl border border-zinc-200 bg-white" />;
  }
  const price = imagePrice(status.image.model);
  const cost = status.simulated
    ? "This is a demo workspace, so the test is simulated and free."
    : confirm === "image"
      ? `This sends a paid image request${price ? ` of about $${price.toFixed(3)}` : ""} to your Gemini account.`
      : "This sends one small text request to your Gemini account. It is free on the free tier and costs a fraction of a cent on a paid plan.";

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-bold text-zinc-900">Gemini Integration</h2>
        <p className="text-xs text-zinc-500">Marketing Studio uses Google Gemini. Statuses reflect the last real request.</p>
      </div>
      {status.simulated && <Badge variant="warning">Simulated demo: no Gemini requests are sent</Badge>}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Capability title="Connection" status={status.connection} />
        {status.imagesEnabled ? (
          <Capability title="Image generation" status={status.image} />
        ) : (
          <div className={card}>
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-bold text-zinc-900">Image generation</p>
              <Badge variant="info">Off</Badge>
            </div>
            <p className="mt-2 text-[11px] text-zinc-500">No paid image requests are sent. Set <code className="break-all">GEMINI_IMAGE_GENERATION</code> to enabled on the server to turn it on.</p>
          </div>
        )}
        <Capability title="Caption generation" status={status.text} />
      </div>

      <dl className={`${card} grid grid-cols-1 gap-2 text-xs text-zinc-700 sm:grid-cols-3`}>
        <div><dt className="font-bold">API key</dt><dd>{status.apiKeyConfigured ? "Set on the server" : "Not set (GEMINI_API_KEY)"}</dd></div>
        <div>
          <dt className="font-bold">Billing</dt>
          <dd>{!status.imagesEnabled ? "Not needed for captions on the free tier" : status.billing === "verified" ? "Active: an image was generated" : status.billing === "required" ? "Required for image generation" : "Cannot be verified through the API"}</dd>
        </div>
        <div>
          <dt className="font-bold">Quota</dt>
          <dd>Not available through the API. <a className="font-semibold text-amber-700" href="https://aistudio.google.com/rate-limit" target="_blank" rel="noreferrer">View in Google AI Studio</a></dd>
        </div>
      </dl>

      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" disabled={Boolean(busy)} isLoading={busy === "connection"} onClick={() => void run("connection")}>Test Connection</Button>
        <Button size="sm" variant="outline" disabled={Boolean(busy)} isLoading={busy === "models"} onClick={() => void run("models")}>Verify Available Models</Button>
        <Button size="sm" variant="outline" disabled={Boolean(busy)} isLoading={busy === "caption"} onClick={() => setConfirm("caption")}>Test Caption Generation</Button>
        {status.imagesEnabled && (
          <Button size="sm" variant="outline" disabled={Boolean(busy)} isLoading={busy === "image"} onClick={() => setConfirm("image")}>Test Image Generation</Button>
        )}
        <Button size="sm" variant="ghost" disabled={Boolean(busy)} onClick={() => { setBusy("refresh"); void refresh().finally(() => setBusy("")); }}>Refresh Status</Button>
      </div>

      {message && (
        <p role="status" className={`rounded-xl p-3 text-xs ${message.ok ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700"}`}>{message.text}</p>
      )}
      {preview &&
        (preview.startsWith("/") || preview.startsWith("data:") || preview.startsWith("https:") ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={preview} alt="Test result" className="h-48 w-48 rounded-2xl object-cover" />
        ) : (
          <p dir="auto" className={`${card} text-xs text-zinc-700`}>{preview}</p>
        ))}
      {models && (
        <div className={`${card} space-y-2 text-xs text-zinc-700`}>
          <p><strong>Image models:</strong> {models.imageModels.join(", ") || "none"}</p>
          <p><strong>Text models:</strong> {models.textModels.join(", ") || "none"}</p>
          <p className="text-zinc-500">Change models with GEMINI_IMAGE_MODEL and GEMINI_TEXT_MODEL on the server.</p>
        </div>
      )}

      <Modal open={confirm !== null} onClose={() => setConfirm(null)} title={confirm === "image" ? "Test image generation?" : "Test caption generation?"} size="sm"
        footer={<>
          <Button size="sm" variant="outline" onClick={() => setConfirm(null)}>Cancel</Button>
          <Button size="sm" onClick={() => confirm && void run(confirm)}>Run test</Button>
        </>}>
        <p className="text-sm text-zinc-600">{cost}</p>
      </Modal>
    </div>
  );
}

"use client";

import React, { useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { call } from "@/features/complaints/request";
import { useAction } from "@/features/loyalty/shared";

const MAX_SIDE = 1600;

/** Phone photos are large, so the picture is made smaller before it is sent. */
async function smaller(file: File): Promise<Blob> {
  const picture = await createImageBitmap(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(picture.width, picture.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(picture.width * scale);
  canvas.height = Math.round(picture.height * scale);
  canvas.getContext("2d")!.drawImage(picture, 0, 0, canvas.width, canvas.height);
  picture.close();
  return new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("The picture could not be read."))), "image/jpeg", 0.8));
}

export function Proof({ kind, jobId, taken, onSaved }: { kind: "PHOTO" | "SIGNATURE"; jobId: string; taken: boolean; onSaved: () => unknown }) {
  const { busy, run } = useAction();
  const pad = useRef<HTMLCanvasElement>(null);
  const [drawn, setDrawn] = useState(false);
  const send = (make: () => Promise<Blob>, name: string) => run(async () => {
    const form = new FormData();
    form.set("kind", kind);
    form.set("file", new File([await make()], name));
    await call(`/api/rider/deliveries/${jobId}/proof`, "POST", form);
    await onSaved();
  }, kind === "PHOTO" ? "Photo saved" : "Signature saved");
  if (taken) return <p className="font-semibold text-emerald-800">{kind === "PHOTO" ? "The photo is saved." : "The signature is saved."}</p>;
  if (kind === "PHOTO") return (
    <label className="flex min-h-12 cursor-pointer items-center justify-center rounded-xl border-2 border-dashed border-zinc-300 bg-white px-3 text-center font-semibold text-zinc-800 focus-within:border-zinc-900">{busy ? "Saving the photo..." : "Take a photo of the delivered order"}<input type="file" accept="image/*" capture="environment" disabled={busy} className="sr-only" onChange={(e) => { const file = e.target.files?.[0]; if (file) void send(() => smaller(file), "photo.jpg"); }} /></label>
  );
  const at = (event: React.PointerEvent<HTMLCanvasElement>) => { const box = event.currentTarget.getBoundingClientRect(); return [((event.clientX - box.left) / box.width) * 600, ((event.clientY - box.top) / box.height) * 200] as const; };
  const clear = () => { pad.current?.getContext("2d")?.clearRect(0, 0, 600, 200); setDrawn(false); };
  const png = () => new Promise<Blob>((resolve, reject) => {
    const page = document.createElement("canvas");
    page.width = 600; page.height = 200;
    const ink = page.getContext("2d")!;
    ink.fillStyle = "#fff"; ink.fillRect(0, 0, 600, 200); ink.drawImage(pad.current!, 0, 0);
    page.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("The signature could not be saved."))), "image/png");
  });
  return (
    <div className="space-y-2"><p className="font-semibold text-zinc-800">Customer&apos;s signature</p>
      <canvas ref={pad} width={600} height={200} aria-label="Signature area" className="h-36 w-full touch-none rounded-xl border-2 border-dashed border-zinc-300 bg-white"
        onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); const ink = e.currentTarget.getContext("2d")!; ink.lineWidth = 3; ink.lineCap = "round"; ink.strokeStyle = "#18181b"; ink.beginPath(); ink.moveTo(...at(e)); setDrawn(true); }}
        onPointerMove={(e) => { if (!e.buttons) return; const ink = e.currentTarget.getContext("2d")!; ink.lineTo(...at(e)); ink.stroke(); }} />
      <div className="flex gap-2"><Button type="button" size="sm" className="h-10" isLoading={busy} disabled={!drawn} onClick={() => void send(png, "signature.png")}>Save signature</Button><Button type="button" size="sm" variant="outline" className="h-10" onClick={clear}>Clear</Button></div></div>
  );
}

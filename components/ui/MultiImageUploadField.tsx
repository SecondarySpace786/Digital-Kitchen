"use client";

import React, { useRef, useState } from "react";
import { Loader2, Plus, Trash2, Upload } from "lucide-react";
import { useToast } from "@/components/ui/ToastProvider";

export interface GuideImageItem {
  url: string;
  publicId?: string | null;
  caption?: string;
}

interface MultiImageUploadFieldProps {
  label: string;
  helperText?: string;
  value: GuideImageItem[];
  onChange: (next: GuideImageItem[]) => void;
  folder?: "menu" | "branding" | "riders" | "general";
}

export function MultiImageUploadField({
  label,
  helperText,
  value,
  onChange,
  folder = "general",
}: MultiImageUploadFieldProps) {
  const { toast } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [urlInput, setUrlInput] = useState("");

  const handleFilesSelected = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = "";
    if (files.length === 0) return;

    setUploading(true);
    const uploaded: GuideImageItem[] = [];
    let failedCount = 0;

    try {
      for (const file of files) {
        const formData = new FormData();
        formData.append("file", file);
        formData.append("folder", folder);

        const res = await fetch("/api/upload", {
          method: "POST",
          body: formData,
        });
        const data = await res.json().catch(() => null);
        if (res.ok && data?.url) {
          uploaded.push({
            url: data.url as string,
            publicId: (data.publicId as string | undefined) ?? null,
            caption: "",
          });
        } else {
          failedCount += 1;
        }
      }

      if (uploaded.length > 0) {
        onChange([...value, ...uploaded]);
        toast({
          variant: "success",
          title: `${uploaded.length} image${uploaded.length > 1 ? "s" : ""} uploaded`,
          description: "Click Save Settings below to publish to your Guest Guide.",
        });
      }

      if (failedCount > 0) {
        toast({
          variant: "error",
          title: `${failedCount} image${failedCount > 1 ? "s" : ""} failed`,
          description: "Ensure files are JPG/PNG/WebP/GIF and under 5 MB.",
        });
      }
    } catch {
      toast({
        variant: "error",
        title: "Upload error",
        description: "Unable to upload images right now.",
      });
    } finally {
      setUploading(false);
    }
  };

  const handleAddUrl = () => {
    const trimmed = urlInput.trim();
    if (!trimmed) return;
    if (!trimmed.startsWith("/") && !/^https?:\/\/.+/.test(trimmed)) {
      toast({
        variant: "error",
        title: "Invalid URL",
        description: "Enter a valid https:// image URL.",
      });
      return;
    }
    onChange([...value, { url: trimmed, publicId: null, caption: "" }]);
    setUrlInput("");
  };

  const handleRemove = (idx: number) => {
    const target = value[idx];
    const next = value.filter((_, i) => i !== idx);
    onChange(next);

    if (target?.url || target?.publicId) {
      void fetch("/api/upload", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          url: target.url,
          publicId: target.publicId ?? null,
        }),
      }).catch(() => {});
    }
  };

  const handleCaptionChange = (idx: number, caption: string) => {
    onChange(
      value.map((item, i) => (i === idx ? { ...item, caption } : item))
    );
  };

  return (
    <div className="space-y-3 rounded-2xl border border-zinc-200 bg-zinc-50/70 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-zinc-700">
            {label} ({value.length})
          </p>
          {helperText && (
            <p className="mt-0.5 text-[11px] text-zinc-500">{helperText}</p>
          )}
        </div>

        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept="image/jpeg,image/png,image/webp,image/gif"
          className="hidden"
          onChange={handleFilesSelected}
        />

        <button
          type="button"
          disabled={uploading}
          onClick={() => fileInputRef.current?.click()}
          className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-amber-600 px-3 text-xs font-semibold text-white shadow-xs hover:bg-amber-700 disabled:opacity-60 cursor-pointer"
        >
          {uploading ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Upload className="h-3.5 w-3.5" />
          )}
          {uploading ? "Uploading..." : "Upload Pics (Multiple)"}
        </button>
      </div>

      {/* Optional external URL input */}
      <div className="flex items-center gap-2">
        <input
          type="text"
          value={urlInput}
          onChange={(e) => setUrlInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              handleAddUrl();
            }
          }}
          placeholder="Or paste an image URL (https://...)"
          className="h-9 min-w-0 flex-1 rounded-xl border border-zinc-200 bg-white px-3 text-xs text-zinc-900 outline-none focus:border-zinc-900"
        />
        <button
          type="button"
          onClick={handleAddUrl}
          className="inline-flex h-9 items-center gap-1 rounded-xl border border-zinc-200 bg-white px-3 text-xs font-semibold text-zinc-700 hover:bg-zinc-100 cursor-pointer"
        >
          <Plus className="h-3.5 w-3.5" />
          Add URL
        </button>
      </div>

      {value.length > 0 && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {value.map((item, idx) => (
            <div
              key={`${item.url}-${idx}`}
              className="overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-2xs"
            >
              <div className="relative aspect-[16/10] w-full bg-zinc-100">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={item.url}
                  alt={item.caption || `Guide image ${idx + 1}`}
                  className="h-full w-full object-cover"
                />
                <button
                  type="button"
                  onClick={() => handleRemove(idx)}
                  aria-label="Remove image"
                  className="absolute right-2 top-2 inline-flex h-7 w-7 items-center justify-center rounded-lg bg-zinc-950/80 text-white hover:bg-rose-600 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
              <div className="p-2">
                <input
                  type="text"
                  value={item.caption ?? ""}
                  onChange={(e) => handleCaptionChange(idx, e.target.value)}
                  placeholder={`Caption for pic #${idx + 1} (optional)`}
                  className="h-8 w-full rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 text-[11px] text-zinc-800 outline-none focus:border-zinc-900 focus:bg-white"
                />
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

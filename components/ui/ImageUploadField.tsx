"use client";

import React, { useRef, useState } from "react";
import { Image as ImageIcon, Loader2, Upload, X } from "lucide-react";
import { useToast } from "@/components/ui/ToastProvider";

interface ImageUploadFieldProps {
  label: string;
  value: string;
  onChange: (nextUrl: string) => void;
  publicId?: string | null;
  onPublicIdChange?: (nextPublicId: string | null) => void;
  folder?: "menu" | "branding" | "riders" | "general";
  placeholder?: string;
  error?: string;
}

export function ImageUploadField({
  label,
  value,
  onChange,
  publicId,
  onPublicIdChange,
  folder = "general",
  placeholder = "https://... or upload an image",
  error,
}: ImageUploadFieldProps) {
  const { toast } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [localPublicId, setLocalPublicId] = useState<string | null>(
    publicId ?? null
  );

  const activePublicId = publicId !== undefined ? publicId : localPublicId;

  const updatePublicId = (nextId: string | null) => {
    setLocalPublicId(nextId);
    onPublicIdChange?.(nextId);
  };

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setUploading(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("folder", folder);
      if (activePublicId) {
        formData.append("previousPublicId", activePublicId);
      }
      if (value) {
        formData.append("previousUrl", value);
      }

      const res = await fetch("/api/upload", {
        method: "POST",
        body: formData,
      });
      const data = await res.json();
      if (!res.ok || !data?.url) {
        toast({
          variant: "error",
          title: "Image upload failed",
          description:
            data?.error?.message ?? "Please select a valid image under 5 MB.",
        });
        return;
      }

      onChange(data.url as string);
      updatePublicId((data.publicId as string | undefined) ?? null);
      toast({
        variant: "success",
        title: "Image uploaded",
        description:
          data.provider === "cloudinary"
            ? "Uploaded to Cloudinary CDN."
            : "Saved to local workspace uploads.",
      });
    } catch {
      toast({
        variant: "error",
        title: "Upload error",
        description: "Unable to upload image right now.",
      });
    } finally {
      setUploading(false);
    }
  };

  const handleRemove = () => {
    const prevUrl = value;
    const prevId = activePublicId;
    onChange("");
    updatePublicId(null);

    if (prevUrl || prevId) {
      void fetch("/api/upload", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: prevUrl, publicId: prevId }),
      }).catch(() => {});
    }
  };

  return (
    <div className="space-y-1.5">
      <label className="block text-xs font-semibold uppercase tracking-wide text-zinc-600">
        {label}
      </label>

      <div className="flex flex-wrap items-center gap-2">
        {value ? (
          <div className="relative h-10 w-10 shrink-0 overflow-hidden rounded-xl border border-zinc-200 bg-zinc-50">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={value}
              alt={label}
              className="h-full w-full object-cover"
            />
            <button
              type="button"
              onClick={handleRemove}
              aria-label={`Remove ${label}`}
              className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-zinc-900 text-white shadow-xs cursor-pointer"
            >
              <X className="h-2.5 w-2.5" />
            </button>
          </div>
        ) : (
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-dashed border-zinc-300 bg-zinc-50 text-zinc-400">
            <ImageIcon className="h-4 w-4" />
          </div>
        )}

        <input
          type="text"
          value={value}
          onChange={(e) => {
            onChange(e.target.value);
            if (!e.target.value) updatePublicId(null);
          }}
          placeholder={placeholder}
          className="h-10 min-w-0 flex-1 rounded-xl border border-zinc-200 bg-white px-3 text-xs text-zinc-900 outline-none focus:border-zinc-900"
        />

        <input
          ref={fileInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/gif"
          className="hidden"
          onChange={handleFileSelected}
        />

        <button
          type="button"
          disabled={uploading}
          onClick={() => fileInputRef.current?.click()}
          className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl border border-zinc-200 bg-zinc-50 px-3 text-xs font-semibold text-zinc-800 hover:bg-zinc-100 disabled:opacity-60 cursor-pointer"
        >
          {uploading ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Upload className="h-3.5 w-3.5 text-amber-600" />
          )}
          {uploading ? "Uploading..." : "Upload"}
        </button>
      </div>

      {error && <p className="text-[11px] font-medium text-rose-600">{error}</p>}
    </div>
  );
}

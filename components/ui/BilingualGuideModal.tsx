"use client";

import { exitMotion } from "@/components/motion/exitMotion";
import React, { useEffect, useRef, useState } from "react";
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Download,
  Globe,
  Image as ImageIcon,
  Maximize2,
  Minimize2,
  X,
} from "lucide-react";
import type { GuideDefinition } from "@/config/system-guides";
import { cn } from "@/lib/utils";

export interface BilingualGuideImage {
  url: string;
  caption?: string;
}

export function BilingualGuideModal({
  open,
  onClose,
  guide,
  images = [],
}: {
  open: boolean;
  onClose: () => void;
  guide: GuideDefinition;
  images?: BilingualGuideImage[];
}) {
  const [lang, setLang] = useState<"en" | "ro">("en");
  const [viewerOpen, setViewerOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [saving, setSaving] = useState(false);
  const viewerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onFullscreenChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener("fullscreenchange", onFullscreenChange);
    return () => {
      document.removeEventListener("fullscreenchange", onFullscreenChange);
    };
  }, []);

  if (!open) return null;

  const currentImage = images[activeIndex] ?? null;

  const openViewerAt = (index = 0) => {
    setActiveIndex(index);
    setViewerOpen(true);
  };

  const closeViewer = async () => {
    if (document.fullscreenElement) {
      await document.exitFullscreen().catch(() => {});
    }
    setViewerOpen(false);
  };

  const toggleFullscreen = async () => {
    if (!viewerRef.current) return;
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else {
        await viewerRef.current.requestFullscreen();
      }
    } catch {
      // Fullscreen not supported on this device/browser
    }
  };

  const handleDownloadImage = async () => {
    if (!currentImage?.url) return;
    setSaving(true);
    try {
      const response = await fetch(currentImage.url);
      const blob = await response.blob();
      const blobUrl = URL.createObjectURL(blob);
      const ext = blob.type.split("/")[1]?.split(";")[0] || "png";
      const link = document.createElement("a");
      link.href = blobUrl;
      link.download = `tableos-guide-${activeIndex + 1}.${ext}`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(blobUrl);
    } catch {
      window.open(currentImage.url, "_blank", "noopener,noreferrer");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      onClick={onClose}
      ref={exitMotion} className="motion-overlay fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/55 p-4 backdrop-blur-xs"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-3xl border border-zinc-200 bg-white shadow-2xl"
      >
        {/* Header */}
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-zinc-200 bg-zinc-900 px-6 py-4 text-white">
          <div className="min-w-0">
            <p className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-amber-400">
              <BookOpen className="h-3.5 w-3.5" />
              {lang === "en" ? "Interactive System Guide" : "Mukammal Guide"}
            </p>
            <h2 className="mt-0.5 text-lg font-extrabold tracking-tight">
              {lang === "en" ? guide.titleEn : guide.titleRo}
            </h2>
            <p className="mt-0.5 text-xs text-zinc-300">
              {lang === "en" ? guide.subtitleEn : guide.subtitleRo}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {/* Visual Guide Button */}
            <button
              type="button"
              onClick={() => openViewerAt(0)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/40 bg-amber-500/15 px-3 py-1.5 text-xs font-semibold text-amber-300 hover:bg-amber-500/25 transition-colors cursor-pointer"
            >
              <ImageIcon className="h-3.5 w-3.5" />
              {lang === "en" ? "Visual Guide" : "Tasweeri Guide"}
              {images.length > 0 && (
                <span className="rounded-full bg-amber-500 px-1.5 py-0.2 text-[10px] font-bold text-zinc-950">
                  {images.length}
                </span>
              )}
            </button>

            {/* English / Roman Urdu Toggle */}
            <div className="inline-flex items-center rounded-xl border border-white/15 bg-white/10 p-0.5 text-xs font-semibold">
              <button
                type="button"
                onClick={() => setLang("en")}
                className={cn(
                  "inline-flex items-center gap-1 rounded-lg px-2.5 py-1 transition-colors cursor-pointer",
                  lang === "en"
                    ? "bg-amber-500 text-zinc-950"
                    : "text-zinc-200 hover:text-white"
                )}
              >
                <Globe className="h-3 w-3" />
                English
              </button>
              <button
                type="button"
                onClick={() => setLang("ro")}
                className={cn(
                  "rounded-lg px-2.5 py-1 transition-colors cursor-pointer",
                  lang === "ro"
                    ? "bg-amber-500 text-zinc-950"
                    : "text-zinc-200 hover:text-white"
                )}
              >
                Roman Urdu
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close guide"
              className="rounded-xl p-1.5 text-zinc-300 hover:bg-white/10 hover:text-white cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Sections */}
        <div className="flex-1 overflow-y-auto p-6 space-y-4 bg-[#f8f7f4]">
          {guide.sections.map((sec, idx) => {
            const title = lang === "en" ? sec.titleEn : sec.titleRo;
            const summary = lang === "en" ? sec.summaryEn : sec.summaryRo;
            const points = lang === "en" ? sec.pointsEn : sec.pointsRo;
            return (
              <div
                key={`${title}-${idx}`}
                className="rounded-2xl border border-zinc-200 bg-white p-4 shadow-2xs space-y-2"
              >
                <h3 className="text-sm font-bold text-zinc-900">{title}</h3>
                <p className="text-xs leading-relaxed text-zinc-600">
                  {summary}
                </p>
                {points.length > 0 && (
                  <ul className="space-y-1 pt-1 text-xs text-zinc-700">
                    {points.map((pt, pIdx) => (
                      <li key={pIdx} className="flex items-start gap-2">
                        <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-amber-600" />
                        <span>{pt}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            );
          })}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-200 bg-white px-6 py-3 text-xs">
          <span className="text-zinc-500">
            {lang === "en"
              ? "Switch to Roman Urdu anytime using the toggle above."
              : "Uper diye gaye toggle se kisi bhi waqt English mein parh sakte hain."}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => openViewerAt(0)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs font-semibold text-zinc-800 hover:bg-zinc-100 cursor-pointer"
            >
              <ImageIcon className="h-3.5 w-3.5 text-amber-600" />
              {lang === "en" ? "Open Guide Pics" : "Guide Pics Kholain"}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl bg-zinc-900 px-4 py-2 text-xs font-semibold text-white hover:bg-zinc-800 cursor-pointer"
            >
              {lang === "en" ? "Got It" : "Samajh Aa Gaya"}
            </button>
          </div>
        </div>
      </div>

      {/* Visual Guide Image Viewer + Fullscreen + Save */}
      {viewerOpen && (
        <div
          ref={viewerRef}
          onClick={(e) => {
            e.stopPropagation();
            void closeViewer();
          }}
          className="motion-overlay fixed inset-0 z-[60] flex flex-col justify-between bg-zinc-950/95 p-4 text-white"
        >
          {/* Viewer Top Bar */}
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-white/5 px-4 py-2.5"
          >
            <div className="flex items-center gap-2 text-xs font-semibold">
              <ImageIcon className="h-4 w-4 text-amber-400" />
              <span>
                {images.length > 0
                  ? `${lang === "en" ? "Visual Guide" : "Tasweeri Guide"} (${
                      activeIndex + 1
                    } / ${images.length})`
                  : lang === "en"
                  ? "Visual Guide"
                  : "Tasweeri Guide"}
              </span>
            </div>

            <div className="flex items-center gap-2">
              {currentImage && (
                <>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void handleDownloadImage()}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-3 py-1.5 text-xs font-bold text-zinc-950 hover:bg-amber-400 disabled:opacity-60 cursor-pointer"
                  >
                    <Download className="h-3.5 w-3.5" />
                    {saving
                      ? lang === "en"
                        ? "Saving..."
                        : "Save ho raha..."
                      : lang === "en"
                      ? "Save Image"
                      : "Save Karein"}
                  </button>
                  <button
                    type="button"
                    onClick={() => void toggleFullscreen()}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/10 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/20 cursor-pointer"
                  >
                    {isFullscreen ? (
                      <>
                        <Minimize2 className="h-3.5 w-3.5" />
                        {lang === "en" ? "Exit Fullscreen" : "Normal Screen"}
                      </>
                    ) : (
                      <>
                        <Maximize2 className="h-3.5 w-3.5" />
                        {lang === "en" ? "Full Screen" : "Full Screen"}
                      </>
                    )}
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => void closeViewer()}
                aria-label="Close visual guide"
                className="rounded-xl bg-white/10 p-1.5 text-white hover:bg-white/20 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Main Image Stage */}
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative flex flex-1 items-center justify-center overflow-hidden py-4"
          >
            {currentImage ? (
              <>
                {images.length > 1 && (
                  <button
                    type="button"
                    onClick={() =>
                      setActiveIndex(
                        (prev) => (prev - 1 + images.length) % images.length
                      )
                    }
                    aria-label="Previous image"
                    className="absolute left-2 z-10 rounded-full bg-white/15 p-2.5 text-white hover:bg-white/25 cursor-pointer"
                  >
                    <ChevronLeft className="h-5 w-5" />
                  </button>
                )}

                <div className="flex max-h-full max-w-full flex-col items-center gap-3">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={currentImage.url}
                    alt={currentImage.caption || `Guide visual ${activeIndex + 1}`}
                    className="max-h-[72vh] max-w-full rounded-2xl object-contain shadow-2xl"
                  />
                  {currentImage.caption && (
                    <p className="rounded-xl bg-white/10 px-4 py-1.5 text-xs font-medium text-zinc-100">
                      {currentImage.caption}
                    </p>
                  )}
                </div>

                {images.length > 1 && (
                  <button
                    type="button"
                    onClick={() =>
                      setActiveIndex((prev) => (prev + 1) % images.length)
                    }
                    aria-label="Next image"
                    className="absolute right-2 z-10 rounded-full bg-white/15 p-2.5 text-white hover:bg-white/25 cursor-pointer"
                  >
                    <ChevronRight className="h-5 w-5" />
                  </button>
                )}
              </>
            ) : (
              <div className="max-w-md rounded-2xl border border-white/15 bg-white/5 p-6 text-center space-y-2">
                <ImageIcon className="mx-auto h-8 w-8 text-amber-400" />
                <p className="text-sm font-bold">
                  {lang === "en"
                    ? "No Visual Guide Pics Uploaded Yet"
                    : "Abhi Koi Guide Pic Upload Nahi Hui"}
                </p>
                <p className="text-xs text-zinc-300">
                  {lang === "en"
                    ? "Restaurant owners can upload unlimited guide images from Dashboard → Settings → Guest Guide Visuals."
                    : "Owner Dashboard → Settings → Guest Guide Visuals mein ja kar jitni marzi guide pics upload kar sakte hain."}
                </p>
              </div>
            )}
          </div>

          {/* Thumbnail Strip */}
          {images.length > 1 && (
            <div
              onClick={(e) => e.stopPropagation()}
              className="flex items-center justify-center gap-2 overflow-x-auto pb-1"
            >
              {images.map((img, i) => (
                <button
                  key={`${img.url}-${i}`}
                  type="button"
                  onClick={() => setActiveIndex(i)}
                  className={cn(
                    "h-14 w-20 shrink-0 overflow-hidden rounded-xl border-2 transition-all cursor-pointer",
                    i === activeIndex
                      ? "border-amber-400 scale-105"
                      : "border-white/20 opacity-60 hover:opacity-100"
                  )}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={img.url}
                    alt={img.caption || `Thumbnail ${i + 1}`}
                    className="h-full w-full object-cover"
                  />
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

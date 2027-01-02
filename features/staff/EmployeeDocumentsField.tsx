"use client";

import React, { useRef, useState } from "react";
import {
  CheckCircle2,
  Download,
  Eye,
  FileImage,
  FileText,
  Plus,
  RefreshCw,
  Trash2,
  UploadCloud,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { withBranch } from "@/lib/organization/tab-branch";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/ToastProvider";
import {
  EMPLOYEE_DOCUMENT_CATEGORIES,
  type EmployeeDocument,
  type EmployeeDocumentCategory,
} from "@/lib/employee";
import { cn } from "@/lib/utils";

const ACCEPT_ATTR = ".pdf,.doc,.docx,.png,.jpg,.jpeg,.webp";
const MAX_BYTES = 4 * 1024 * 1024;

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function buildDocumentUrl(
  doc: EmployeeDocument,
  mode: "inline" | "attachment"
) {
  return `/api/staff/documents/file?publicId=${encodeURIComponent(
    doc.publicId
  )}&name=${encodeURIComponent(doc.originalName)}&mode=${mode}`;
}

export function DocumentPreviewModal({
  doc,
  onClose,
}: {
  doc: EmployeeDocument;
  onClose: () => void;
}) {
  const isImage = ["png", "jpg", "jpeg", "webp"].includes(doc.ext.toLowerCase());
  const isPdf = doc.ext.toLowerCase() === "pdf";
  const inlineUrl = buildDocumentUrl(doc, "inline");
  const downloadUrl = buildDocumentUrl(doc, "attachment");

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-3xl border border-zinc-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between gap-3 border-b border-zinc-200 px-5 py-3.5">
          <div className="min-w-0">
            <p className="truncate text-sm font-bold text-zinc-900">
              {doc.originalName}
            </p>
            <p className="text-[11px] text-zinc-500">
              {doc.label || EMPLOYEE_DOCUMENT_CATEGORIES[doc.category]} ·{" "}
              {formatBytes(doc.sizeBytes)}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <a
              href={downloadUrl}
              className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3 text-xs font-semibold text-zinc-800 hover:bg-zinc-50"
            >
              <Download className="h-3.5 w-3.5" />
              Download
            </a>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close preview"
              className="rounded-lg p-1.5 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-auto bg-zinc-100 p-4 flex items-center justify-center min-h-[360px]">
          {isImage ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={inlineUrl}
              alt={doc.originalName}
              className="max-h-[70vh] w-auto rounded-xl border border-zinc-200 bg-white shadow-xs object-contain"
            />
          ) : isPdf ? (
            <iframe
              src={inlineUrl}
              title={doc.originalName}
              className="h-[70vh] w-full rounded-xl border border-zinc-200 bg-white"
            />
          ) : (
            <div className="rounded-2xl border border-zinc-200 bg-white p-8 text-center space-y-3 max-w-sm">
              <FileText className="mx-auto h-10 w-10 text-amber-600" />
              <p className="text-sm font-bold text-zinc-900">
                Inline preview unavailable for .{doc.ext.toUpperCase()}
              </p>
              <p className="text-xs text-zinc-500">
                Microsoft Word documents can be downloaded to open securely on your device.
              </p>
              <a
                href={downloadUrl}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-zinc-900 px-4 text-xs font-semibold text-white hover:bg-zinc-800"
              >
                <Download className="h-3.5 w-3.5" />
                Download {doc.originalName}
              </a>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function DocumentCard({
  doc,
  onPreview,
  onReplace,
  onRemove,
  compact = false,
}: {
  doc: EmployeeDocument;
  onPreview: (doc: EmployeeDocument) => void;
  onReplace?: (doc: EmployeeDocument) => void;
  onRemove?: (doc: EmployeeDocument) => void;
  compact?: boolean;
}) {
  const isImage = ["png", "jpg", "jpeg", "webp"].includes(doc.ext.toLowerCase());
  const Icon = isImage ? FileImage : FileText;

  return (
    <div
      className={cn(
        "flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-zinc-200 bg-white px-3.5 py-2.5 shadow-2xs",
        compact && "bg-zinc-50/70"
      )}
    >
      <div className="flex items-center gap-3 min-w-0 flex-1">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-100/90 text-amber-700">
          <Icon className="h-5 w-5" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <p className="truncate text-xs font-bold text-zinc-900">
              {doc.originalName}
            </p>
            <Badge variant="success" className="text-[10px] px-1.5 py-0">
              <CheckCircle2 className="h-2.5 w-2.5" />
              Uploaded
            </Badge>
          </div>
          <p className="truncate text-[11px] text-zinc-500">
            {doc.label || EMPLOYEE_DOCUMENT_CATEGORIES[doc.category]} ·{" "}
            {formatBytes(doc.sizeBytes)} ·{" "}
            {new Date(doc.uploadedAt).toLocaleDateString()}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-1 shrink-0">
        <button
          type="button"
          onClick={() => onPreview(doc)}
          title="Preview"
          aria-label={`Preview ${doc.originalName}`}
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-600 hover:border-amber-300 hover:bg-amber-50 hover:text-amber-700 cursor-pointer"
        >
          <Eye className="h-3.5 w-3.5" />
        </button>
        <a
          href={buildDocumentUrl(doc, "attachment")}
          title="Download"
          aria-label={`Download ${doc.originalName}`}
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-600 hover:border-zinc-300 hover:bg-zinc-100 hover:text-zinc-900"
        >
          <Download className="h-3.5 w-3.5" />
        </a>
        {onReplace && (
          <button
            type="button"
            onClick={() => onReplace(doc)}
            title="Replace"
            aria-label={`Replace ${doc.originalName}`}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-600 hover:border-amber-300 hover:bg-amber-50 hover:text-amber-700 cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" />
          </button>
        )}
        {onRemove && (
          <button
            type="button"
            onClick={() => {
              if (window.confirm(`Remove "${doc.originalName}"?`)) {
                onRemove(doc);
              }
            }}
            title="Remove"
            aria-label={`Remove ${doc.originalName}`}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-200 bg-white text-rose-500 hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700 cursor-pointer"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
    </div>
  );
}

export function EmployeeDocumentsField({
  documents,
  onChange,
  onTempUploaded,
}: {
  documents: EmployeeDocument[];
  onChange: (next: EmployeeDocument[]) => void;
  onTempUploaded?: (publicId: string) => void;
}) {
  const { toast } = useToast();
  const cvInputRef = useRef<HTMLInputElement | null>(null);
  const extraInputRef = useRef<HTMLInputElement | null>(null);
  const replaceTargetRef = useRef<EmployeeDocument | null>(null);

  const [dragging, setDragging] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [showExtra, setShowExtra] = useState(false);
  const [extraCategory, setExtraCategory] =
    useState<EmployeeDocumentCategory>("EXPERIENCE_CERTIFICATE");
  const [extraLabel, setExtraLabel] = useState("");
  const [previewDoc, setPreviewDoc] = useState<EmployeeDocument | null>(null);

  const cvDoc = documents.find((d) => d.category === "CV_RESUME") ?? null;
  const extraDocs = documents.filter((d) => d.id !== cvDoc?.id);

  const uploadFile = (
    file: File,
    category: EmployeeDocumentCategory,
    label: string,
    replacingDoc?: EmployeeDocument | null
  ) => {
    if (file.size > MAX_BYTES) {
      toast({
        variant: "error",
        title: "File too large",
        description: "Maximum allowed size is 4 MB per document.",
      });
      return;
    }

    const formData = new FormData();
    formData.append("file", file);
    formData.append("category", category);
    formData.append("label", label || EMPLOYEE_DOCUMENT_CATEGORIES[category]);

    const xhr = new XMLHttpRequest();
    xhr.open("POST", withBranch("/api/staff/documents/upload"));
    setProgress(5);

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) {
        setProgress(Math.max(10, Math.round((event.loaded / event.total) * 95)));
      }
    };

    xhr.onload = () => {
      setProgress(null);
      try {
        const payload = JSON.parse(xhr.responseText || "{}");
        if (xhr.status < 200 || xhr.status >= 300 || !payload?.document) {
          toast({
            variant: "error",
            title: "Upload failed",
            description: payload?.error?.message ?? "Please check file format and retry.",
          });
          return;
        }
        const uploaded = payload.document as EmployeeDocument;
        onTempUploaded?.(uploaded.publicId);

        if (replacingDoc) {
          onChange(
            documents.map((d) => (d.id === replacingDoc.id ? uploaded : d))
          );
          toast({ variant: "success", title: "Document replaced" });
        } else if (category === "CV_RESUME") {
          const rest = documents.filter((d) => d.category !== "CV_RESUME");
          onChange([uploaded, ...rest]);
          toast({ variant: "success", title: "CV / Resume uploaded" });
        } else {
          onChange([...documents, uploaded]);
          setExtraLabel("");
          toast({ variant: "success", title: "Document added" });
        }
      } catch {
        toast({ variant: "error", title: "Invalid server response" });
      }
    };

    xhr.onerror = () => {
      setProgress(null);
      toast({ variant: "error", title: "Network error during upload" });
    };

    xhr.send(formData);
  };

  const handleCvDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      uploadFile(file, "CV_RESUME", "CV / Resume", cvDoc);
    }
  };

  const handleRemove = (doc: EmployeeDocument) => {
    onChange(documents.filter((d) => d.id !== doc.id));
    toast({ variant: "success", title: "Document removed" });
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <label className="text-xs font-semibold uppercase tracking-wide text-zinc-600">
          CV / Resume (Optional)
        </label>
        <span className="text-[11px] text-zinc-400">
          PDF, DOC, DOCX, PNG, JPG, WebP · Max 4 MB
        </span>
      </div>

      <input
        ref={cvInputRef}
        type="file"
        accept={ACCEPT_ATTR}
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (!file) return;
          const target = replaceTargetRef.current;
          replaceTargetRef.current = null;
          uploadFile(
            file,
            target ? target.category : "CV_RESUME",
            target ? target.label : "CV / Resume",
            target
          );
        }}
      />

      {cvDoc ? (
        <DocumentCard
          doc={cvDoc}
          onPreview={setPreviewDoc}
          onReplace={(doc) => {
            replaceTargetRef.current = doc;
            cvInputRef.current?.click();
          }}
          onRemove={handleRemove}
        />
      ) : (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={handleCvDrop}
          onClick={() => {
            replaceTargetRef.current = null;
            cvInputRef.current?.click();
          }}
          className={cn(
            "group flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-4 py-5 text-center transition-all",
            dragging
              ? "border-amber-500 bg-amber-50/90"
              : "border-amber-300/80 bg-[#fcfaf7] hover:border-amber-500 hover:bg-amber-50/50"
          )}
        >
          <div className="mb-2 flex h-10 w-10 items-center justify-center rounded-xl bg-amber-100 text-amber-700 transition-transform group-hover:scale-105">
            <UploadCloud className="h-5 w-5" />
          </div>
          <p className="text-xs font-semibold text-zinc-800">
            Click to upload or drag &amp; drop CV / Resume
          </p>
          <p className="mt-0.5 text-[11px] text-zinc-500">
            Supports PDF, Word (.doc, .docx), PNG, JPEG, WebP (max 4 MB)
          </p>
          <span className="mt-2.5 inline-flex h-8 items-center rounded-xl border border-amber-300 bg-white px-3.5 text-xs font-semibold text-amber-800 shadow-2xs group-hover:bg-amber-600 group-hover:text-white group-hover:border-amber-600 transition-colors">
            Browse Files
          </span>
        </div>
      )}

      {/* Actual Upload Progress Bar */}
      {progress !== null && (
        <div className="space-y-1 rounded-xl border border-amber-200 bg-amber-50/60 px-3 py-2">
          <div className="flex items-center justify-between text-[11px] font-semibold text-amber-900">
            <span>Uploading document securely...</span>
            <span>{progress}%</span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-amber-200/70">
            <div
              className="h-full rounded-full bg-amber-600 transition-all duration-150"
              style={{ width: `${progress}%` }}
            />
          </div>
        </div>
      )}

      {/* Additional Supporting Documents */}
      <div className="space-y-2 pt-1">
        <button
          type="button"
          onClick={() => setShowExtra((prev) => !prev)}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700 hover:underline cursor-pointer"
        >
          <Plus className="h-3.5 w-3.5" />
          {extraDocs.length > 0
            ? `Supporting Documents (${extraDocs.length})`
            : "Add Supporting Document (Certificates, Contract, etc.)"}
        </button>

        {extraDocs.length > 0 && (
          <div className="space-y-2">
            {extraDocs.map((doc) => (
              <DocumentCard
                key={doc.id}
                doc={doc}
                compact
                onPreview={setPreviewDoc}
                onReplace={(d) => {
                  replaceTargetRef.current = d;
                  cvInputRef.current?.click();
                }}
                onRemove={handleRemove}
              />
            ))}
          </div>
        )}

        {showExtra && (
          <div className="flex flex-col gap-2 rounded-2xl border border-zinc-200 bg-zinc-50/60 p-3 sm:flex-row sm:items-center">
            <select
              value={extraCategory}
              onChange={(e) =>
                setExtraCategory(e.target.value as EmployeeDocumentCategory)
              }
              className="h-9 rounded-xl border border-zinc-200 bg-white px-2.5 text-xs outline-none focus:border-amber-500"
            >
              {Object.entries(EMPLOYEE_DOCUMENT_CATEGORIES).map(
                ([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                )
              )}
            </select>
            <input
              type="text"
              value={extraLabel}
              onChange={(e) => setExtraLabel(e.target.value)}
              placeholder="Document label (optional)..."
              className="h-9 flex-1 rounded-xl border border-zinc-200 bg-white px-3 text-xs outline-none focus:border-amber-500"
            />
            <input
              ref={extraInputRef}
              type="file"
              accept={ACCEPT_ATTR}
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (file) {
                  uploadFile(file, extraCategory, extraLabel.trim());
                }
              }}
            />
            <Button
              size="sm"
              variant="outline"
              onClick={() => extraInputRef.current?.click()}
              leftIcon={<UploadCloud className="h-3.5 w-3.5" />}
            >
              Upload
            </Button>
          </div>
        )}
      </div>

      {previewDoc && (
        <DocumentPreviewModal
          doc={previewDoc}
          onClose={() => setPreviewDoc(null)}
        />
      )}
    </div>
  );
}

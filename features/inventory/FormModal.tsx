"use client";

import React, { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { ImageUploadField } from "@/components/ui/ImageUploadField";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";

export type Values = Record<string, unknown>;

export interface Field {
  name: string;
  label: string;
  type?: "text" | "number" | "date" | "select" | "checkbox" | "image" | "lines" | "heading" | "textarea";
  options?: (string | { value: string; label: string })[] | ((values: Values) => (string | { value: string; label: string })[]);
  required?: boolean;
  hint?: string;
  fields?: Field[];
  wide?: boolean;
  showIf?: (values: Values) => boolean;
}

const BOX = "h-10 w-full rounded-xl border border-zinc-200 bg-white px-3 text-sm text-zinc-900 focus:border-zinc-900 focus:outline-none focus:ring-2 focus:ring-zinc-900/10";

function Control({ field, value, values, onChange }: { field: Field; value: unknown; values: Values; onChange: (value: unknown) => void }) {
  if (field.type === "heading") {
    return <p className="border-b border-zinc-100 pb-1 pt-2 text-xs font-bold uppercase tracking-wider text-amber-700">{field.label}</p>;
  }
  if (field.type === "checkbox") {
    return (
      <label className="flex cursor-pointer items-start gap-2 py-2 text-sm text-zinc-800">
        <input type="checkbox" className="mt-0.5 h-4 w-4 accent-amber-600" checked={!!value} onChange={(e) => onChange(e.target.checked)} />
        <span>{field.label}{field.hint && <span className="block text-xs text-zinc-500">{field.hint}</span>}</span>
      </label>
    );
  }
  if (field.type === "image") {
    return <ImageUploadField label={field.label} value={String(value ?? "")} onChange={onChange} />;
  }
  if (field.type === "textarea") {
    return <textarea required={field.required} rows={5} maxLength={3000} dir="auto" className={`${BOX} h-auto py-2`} value={String(value ?? "")} onChange={(e) => onChange(e.target.value)} />;
  }
  if (field.type === "select") {
    const options = typeof field.options === "function" ? field.options(values) : (field.options ?? []);
    return (
      <label className="block space-y-1.5">
        <span className="text-xs font-semibold text-zinc-700">{field.label}{field.required && " *"}</span>
        <select className={BOX} required={field.required} value={String(value ?? "")} onChange={(e) => onChange(e.target.value)}>
          <option value="">{field.required ? "Choose…" : "None"}</option>
          {options.map((o) => {
            const option = typeof o === "string" ? { value: o, label: o } : o;
            return <option key={option.value} value={option.value}>{option.label}</option>;
          })}
        </select>
        {field.hint && <span className="block text-xs text-zinc-500">{field.hint}</span>}
      </label>
    );
  }
  return (
    <Input
      label={field.label}
      hint={field.hint}
      type={field.type ?? "text"}
      required={field.required}
      {...(field.type === "number" ? { min: 0, step: "any", inputMode: "decimal" as const } : {})}
      value={String(value ?? "")}
      onChange={(e) => onChange(e.target.value)}
    />
  );
}

function Lines({ field, rows, onChange }: { field: Field; rows: Values[]; onChange: (rows: Values[]) => void }) {
  const set = (index: number, name: string, value: unknown) =>
    onChange(rows.map((row, i) => (i === index ? { ...row, [name]: value } : row)));
  // Rows that arrive with fixed identities (goods received, counts) cannot be added or removed.
  const fixed = field.fields!.some((f) => f.type === "heading");
  return (
    <div className="space-y-2">
      <p className="text-xs font-semibold text-zinc-700">{field.label}</p>
      {rows.map((row, index) => (
        <div key={index} className="motion-enter grid items-end gap-2 rounded-xl border border-zinc-200 p-2 sm:grid-cols-4">
          {field.fields!.map((column) => (
            <div key={column.name} className={column.wide || column.type === "heading" ? "sm:col-span-4" : undefined}>
              <Control
                field={column.type === "heading" ? { ...column, label: String(row[column.name] ?? "") } : column}
                value={row[column.name]}
                values={row}
                onChange={(value) => set(index, column.name, value)}
              />
            </div>
          ))}
          {!fixed && (
            <Button size="sm" variant="ghost" aria-label="Remove line" onClick={() => onChange(rows.filter((_, i) => i !== index))}>
              <Trash2 className="h-4 w-4" />
            </Button>
          )}
        </div>
      ))}
      {!fixed && (
        <Button size="sm" variant="outline" leftIcon={<Plus className="h-3.5 w-3.5" />} onClick={() => onChange([...rows, {}])}>
          Add line
        </Button>
      )}
    </div>
  );
}

export interface FormSpec {
  title: string;
  description?: string;
  fields: Field[];
  initial?: Values;
  submitLabel?: string;
  /** Live figures worked out from what has been typed. */
  summary?: (values: Values) => React.ReactNode;
  /** Resolves false to keep the form open. */
  onSubmit: (values: Values) => Promise<boolean>;
}

/** Holds what is typed, so a live reload of the page never overwrites it. */
export function FormModal({ spec, onClose }: { spec: FormSpec; onClose: () => void }) {
  const [values, setValues] = useState<Values>(() => spec.initial ?? {});
  const [busy, setBusy] = useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    if (await spec.onSubmit(values)) onClose();
    else setBusy(false);
  };

  return (
    <Modal open onClose={onClose} title={spec.title} description={spec.description} size="lg">
      <form onSubmit={submit} className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          {spec.fields.filter((f) => !f.showIf || f.showIf(values)).map((field) => (
            <div key={field.name} className={field.wide || ["lines", "heading", "image"].includes(field.type ?? "") ? "sm:col-span-2" : undefined}>
              {field.type === "lines" ? (
                <Lines field={field} rows={(values[field.name] as Values[]) ?? []} onChange={(rows) => setValues((v) => ({ ...v, [field.name]: rows }))} />
              ) : (
                <Control field={field} value={values[field.name]} values={values} onChange={(value) => setValues((v) => ({ ...v, [field.name]: value }))} />
              )}
            </div>
          ))}
        </div>
        {spec.summary?.(values)}
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="secondary" isLoading={busy}>{spec.submitLabel ?? "Save"}</Button>
        </div>
      </form>
    </Modal>
  );
}

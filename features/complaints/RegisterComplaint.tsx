"use client";

import React, { useEffect, useRef, useState } from "react";
import { AlertTriangle, CalendarClock, Loader2, Paperclip, Search, ShoppingBag, Star, UserRound, X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/ToastProvider";
import { COMPLAINT_PRIORITIES, COMPLAINT_SOURCES, complaintStatusLabel, groupOfCategory } from "@/lib/cx/complaints";
import { cn } from "@/lib/utils";
import type { findDuplicates, orderForComplaint, searchRelated, searchReviews } from "@/services/cx/complaint-search.service";
import type { listComplaints } from "@/services/cx/complaint.service";
import { call, messageOf, type Wire } from "./request";
import { Field, FIELD, onDay, Section, SOURCE_LABEL, Tag, when } from "./parts";

type Found = Wire<Awaited<ReturnType<typeof searchRelated>>>;
type OrderInfo = Wire<Awaited<ReturnType<typeof orderForComplaint>>>;
type Person = Found["customers"][number];
type Booking = Found["bookings"][number];
type ReviewRow = Wire<Awaited<ReturnType<typeof searchReviews>>>["reviews"][number];
type Duplicate = Wire<Awaited<ReturnType<typeof findDuplicates>>>["complaints"][number];
type Listing = Awaited<ReturnType<typeof listComplaints>>;

const RELATED = "/api/cx/complaints/related";
const BLANK = {
  title: "", category: "", priority: "MEDIUM", source: "IN_PERSON", description: "", contactName: "", contactPhone: "", contactEmail: "",
  orderReference: "", dishItem: "", dishName: "", assignedToId: "", internalNote: "", followUp: false, followUpAt: "",
};
type Form = typeof BLANK;
const MAX_FILE = 1024 * 1024;

/** Waits for typing to pause, then searches. A slower answer to older text is ignored. */
function useSearch<T>(find: string, text: string, open: boolean) {
  const [result, setResult] = useState<{ text: string; data: T | null; error: string | null } | null>(null);
  useEffect(() => {
    if (!open) return;
    let current = true;
    const timer = setTimeout(async () => {
      try {
        const data = await call<T>(`${RELATED}?${new URLSearchParams({ find, q: text.trim() })}`);
        if (current) setResult({ text, data, error: null });
      } catch (error) {
        if (current) setResult({ text, data: null, error: messageOf(error) });
      }
    }, text ? 300 : 0);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [find, open, text]);
  return { data: result?.data ?? null, error: result?.error ?? null, loading: open && result?.text !== text };
}

const ROW = "flex min-h-11 w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs hover:bg-amber-50 focus-visible:bg-amber-50 cursor-pointer";

function Finder({ onPerson, onOrder, onBooking }: { onPerson: (person: Person) => void; onOrder: (id: string) => void; onBooking: (booking: Booking) => void }) {
  const [text, setText] = useState("");
  const [open, setOpen] = useState(false);
  const { data, error, loading } = useSearch<Found>("any", text, open);
  const empty = data && !data.customers.length && !data.orders.length && !data.bookings.length;
  const heading = "px-3 pt-2 text-[10px] font-bold uppercase tracking-wider text-zinc-500";
  return (
    <div className="space-y-2">
      <Field label="Find customer or order" hint="You can also use a customer ID, receipt, booking or delivery number, or a table in use, like T-08.">
        {(props) => (
          <span className="relative block">
            <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-zinc-400" />
            <input {...props} type="search" autoComplete="off" value={text} onFocus={() => setOpen(true)} onChange={(event) => { setText(event.target.value); setOpen(true); }} placeholder="Search customer, phone, email or order ID..." className={cn(FIELD, "pl-9 pr-9")} />
            {loading && <Loader2 className="absolute right-3 top-3 h-4 w-4 animate-spin text-amber-600" />}
          </span>
        )}
      </Field>
      {open && (
        <div aria-live="polite" className="max-h-64 overflow-y-auto rounded-xl border border-zinc-200 pb-1">
          {error && <p role="alert" className="p-3 text-xs font-semibold text-rose-700">{error}</p>}
          {!data && loading && <p className="p-3 text-xs text-zinc-500">Searching…</p>}
          {empty && !loading && <p className="p-3 text-xs text-zinc-500">Nothing matches &quot;{text}&quot;. You can type the details yourself below.</p>}
          {!!data?.customers.length && <p className={heading}>Customers</p>}
          {data?.customers.map((c) => (
            <button key={c.id} type="button" className={ROW} onClick={() => onPerson(c)}>
              <UserRound className="h-4 w-4 shrink-0 text-amber-600" />
              <span className="min-w-0"><b className="text-zinc-900">{c.name ?? "No name"}</b> <span className="font-mono text-[10px] text-zinc-500">{c.code}</span><span className="block break-words text-[11px] text-zinc-500">{[c.phone, c.email].filter(Boolean).join(" · ")}</span></span>
            </button>
          ))}
          {!!data?.orders.length && <p className={heading}>{text.trim() ? "Orders" : "Latest orders"}</p>}
          {data?.orders.map((o) => (
            <button key={o.id} type="button" className={ROW} onClick={() => onOrder(o.id)}>
              <ShoppingBag className="h-4 w-4 shrink-0 text-amber-600" />
              <span className="min-w-0"><b className="text-zinc-900">{o.orderNumber}</b> <span className="text-zinc-600">{o.name ?? "Guest"}</span><span className="block text-[11px] text-zinc-500">{[complaintStatusLabel(o.orderType), o.tableNumber && `Table ${o.tableNumber}`, o.deliveryCode, when(o.createdAt)].filter(Boolean).join(" · ")}</span></span>
            </button>
          ))}
          {!!data?.bookings.length && <p className={heading}>Bookings</p>}
          {data?.bookings.map((b) => (
            <button key={b.id} type="button" className={ROW} onClick={() => onBooking(b)}>
              <CalendarClock className="h-4 w-4 shrink-0 text-amber-600" />
              <span className="min-w-0"><b className="text-zinc-900">{b.guestName}</b><span className="block text-[11px] text-zinc-500">{[complaintStatusLabel(b.type), b.guestPhone, when(b.reservedFor ?? b.createdAt)].filter(Boolean).join(" · ")}</span></span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function ReviewPicker({ onPick, onOpen }: { onPick: (review: ReviewRow) => void; onOpen: (id: string) => void }) {
  const [text, setText] = useState("");
  const { data, error, loading } = useSearch<{ reviews: ReviewRow[] }>("reviews", text, true);
  return (
    <div className="space-y-2">
      <Field label="Find the review" required hint="The review's own words, order and customer are filled in for you.">
        {(props) => <input {...props} type="search" value={text} onChange={(event) => setText(event.target.value)} placeholder="Search review text, customer or order..." className={FIELD} />}
      </Field>
      {error && <p role="alert" className="text-xs font-semibold text-rose-700">{error}</p>}
      <ul aria-live="polite" className="max-h-72 space-y-1.5 overflow-y-auto">
        {loading && !data && <li className="text-xs text-zinc-500">Loading reviews…</li>}
        {data && !data.reviews.length && <li className="text-xs text-zinc-500">No reviews match.</li>}
        {data?.reviews.map((review) => (
          <li key={review.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-200 p-3 text-xs">
            <div className="min-w-0 flex-1">
              <p className="flex items-center gap-1 font-semibold text-zinc-900"><Star className="h-3.5 w-3.5 fill-amber-400 text-amber-500" />{review.rating} of 5 <span className="font-normal text-zinc-500">{[review.name, review.orderNumber, onDay(review.createdAt)].filter(Boolean).join(" · ")}</span></p>
              <p className="mt-0.5 break-words text-zinc-600">{review.text ?? "No written comment"}</p>
            </div>
            {review.complaint
              ? <Button type="button" size="sm" variant="outline" onClick={() => onOpen(review.complaint!.id)}>View existing complaint</Button>
              : <Button type="button" size="sm" onClick={() => onPick(review)}>Use this review</Button>}
          </li>
        ))}
      </ul>
    </div>
  );
}

const Fact = ({ label, value }: { label: string; value: React.ReactNode }) => (value ? <div className="min-w-0"><dt className="text-[10px] text-zinc-500">{label}</dt><dd className="break-words font-semibold text-zinc-800">{value}</dd></div> : null);

export function RegisterComplaint({ categories, staff, mayManage, firstOrder, onClose, onOpen, onSaved }: Pick<Listing, "categories" | "staff"> & {
  mayManage: boolean; firstOrder?: string | null; onClose: () => void; onOpen: (id: string) => void; onSaved: () => unknown;
}) {
  const { toast } = useToast();
  const [form, setForm] = useState<Form>(BLANK);
  const [person, setPerson] = useState<Pick<Person, "id" | "code" | "name" | "phone" | "email"> | null>(null);
  const [order, setOrder] = useState<OrderInfo | null>(null);
  const [booking, setBooking] = useState<Booking | null>(null);
  const [review, setReview] = useState<ReviewRow | null>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [duplicates, setDuplicates] = useState<Duplicate[]>([]);
  const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const body = useRef<HTMLFormElement>(null);

  const set = (change: Partial<Form>) => setForm((current) => ({ ...current, ...change }));
  const field = (key: Exclude<keyof Form, "followUp">) => ({ value: form[key], onChange: (event: { target: { value: string } }) => set({ [key]: event.target.value }) });
  const fromReview = form.source === "GUEST_REVIEW";
  const linked = !!(person || order || booking);

  const errors: Partial<Record<keyof Form | "review", string>> = {
    ...(form.title.trim().length < 3 ? { title: "Enter a short title." } : {}),
    ...(!form.category ? { category: "Choose a category." } : {}),
    ...(!fromReview && form.description.trim().length < 3 ? { description: "Describe what happened." } : {}),
    ...(form.contactEmail && !/^\S+@\S+\.\S+$/.test(form.contactEmail) ? { contactEmail: "Enter a valid email address." } : {}),
    ...(form.followUp && !form.followUpAt ? { followUpAt: "Choose a date." } : {}),
    ...(fromReview && !review ? { review: "Choose the review this complaint comes from." } : {}),
  };
  const shown = checked ? errors : {};

  const orderId = order?.id;
  const customerId = person?.id;
  const { category } = form;
  useEffect(() => {
    let current = true;
    void Promise.resolve()
      .then(() => orderId || customerId
        ? call<{ complaints: Duplicate[] }>(`${RELATED}?${new URLSearchParams({ find: "duplicates", ...(orderId ? { orderId } : {}), ...(customerId ? { customerId } : {}), ...(category ? { category } : {}) })}`)
        : { complaints: [] })
      .then(({ complaints }) => current && setDuplicates(complaints), () => {});
    return () => {
      current = false;
    };
  }, [orderId, customerId, category]);

  const chooseOrder = async (id: string) => {
    setProblem("");
    try {
      const info = await call<OrderInfo>(`${RELATED}?${new URLSearchParams({ find: "order", orderId: id })}`);
      setOrder(info);
      setBooking(null);
      if (info.customer) setPerson({ ...info.customer, name: info.name, phone: info.phone, email: info.email });
      else setPerson(null);
      set({ dishItem: "", dishName: "", orderReference: "", contactName: info.customer ? "" : (info.name ?? "") });
    } catch (error) {
      setProblem(messageOf(error));
    }
  };
  useEffect(() => {
    // Arriving from an order: its customer and dishes are filled in.
    if (firstOrder) void Promise.resolve(firstOrder).then(chooseOrder);
  }, [firstOrder]); // eslint-disable-line react-hooks/exhaustive-deps
  const clearLinks = () => {
    setPerson(null);
    setOrder(null);
    setBooking(null);
    set({ dishItem: "", contactName: "" });
  };

  const addFiles = (list: FileList | null) => {
    const chosen = [...(list ?? [])];
    const tooBig = chosen.filter((f) => f.size > MAX_FILE);
    setProblem(tooBig.length ? `${tooBig.map((f) => f.name).join(", ")}: files can be up to 1 MB.` : "");
    setFiles([...files, ...chosen.filter((f) => f.size <= MAX_FILE)].slice(0, 5));
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setChecked(true);
    if (Object.keys(errors).length) {
      requestAnimationFrame(() => body.current?.querySelector<HTMLElement>("[aria-invalid=true]")?.focus());
      return;
    }
    setBusy(true);
    setProblem("");
    try {
      const dish = order?.items.find((i) => i.id === form.dishItem);
      const saved = fromReview
        ? (await call<{ complaint: { id: string; reference: string; created: boolean } }>(`/api/cx/reviews/${review!.id}`, "POST", { action: "convert", title: form.title, category: form.category, priority: form.priority })).complaint
        : await call<{ id: string; reference: string }>("/api/cx/complaints", "POST", {
            title: form.title, category: form.category, priority: form.priority, source: form.source, description: form.description,
            customerId: person?.id, contactName: form.contactName, contactPhone: form.contactPhone, contactEmail: form.contactEmail,
            orderNumber: order?.orderNumber, bookingId: booking?.id, menuItemId: dish?.menuItemId, dishName: dish ? dish.name : form.dishName, orderReference: form.orderReference,
            assignedToId: form.assignedToId || null, internalNote: form.internalNote, followUpAt: form.followUp ? new Date(form.followUpAt).toISOString() : null,
          });
      const failed: string[] = [];
      for (const file of files) {
        const data = new FormData();
        data.append("file", file);
        await call(`/api/cx/complaints/${saved.id}/attachments`, "POST", data).catch(() => failed.push(file.name));
      }
      toast(failed.length
        ? { variant: "warning", title: `Complaint ${saved.reference} saved`, description: `These files were not added: ${failed.join(", ")}` }
        : { variant: "success", title: `Complaint ${saved.reference} registered` });
      await onSaved();
      onClose();
    } catch (error) {
      setProblem(messageOf(error));
      setBusy(false);
    }
  };

  const stations = order?.items.find((i) => i.id === form.dishItem)?.station ?? order?.stations.join(", ");
  return (
    <Modal open size="lg" onClose={onClose} title="Register Complaint (Internal)" description="Only authorised staff can see this. Fields marked * are required.">
      <form ref={body} noValidate onSubmit={(event) => void submit(event)} className="space-y-5">
        <Field label="Complaint source" required className="sm:max-w-xs">
          {(props) => (
            <select {...props} value={form.source} onChange={(event) => { set({ source: event.target.value }); setReview(null); clearLinks(); }} className={FIELD}>
              {COMPLAINT_SOURCES.filter((s) => s !== "GUEST_REVIEW" || mayManage).map((s) => <option key={s} value={s}>{SOURCE_LABEL[s]}</option>)}
            </select>
          )}
        </Field>

        {fromReview ? (
          <Section title="1. Choose the review">
            {review ? (
              <div className="flex items-start justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs">
                <div className="min-w-0"><p className="font-bold text-zinc-900">{review.rating} of 5 · {onDay(review.createdAt)}{review.orderNumber && ` · ${review.orderNumber}`}</p><p className="mt-1 break-words text-zinc-700">{review.text ?? "No written comment"}</p></div>
                <button type="button" className="shrink-0 font-semibold text-amber-800 underline cursor-pointer" onClick={() => setReview(null)}>Change</button>
              </div>
            ) : (
              <>
                <ReviewPicker onOpen={onOpen} onPick={(r) => { setReview(r); set({ title: r.title ?? r.category ?? "Unhappy guest review", category: r.category ?? "", priority: r.priority ?? (r.rating <= 1 ? "HIGH" : "MEDIUM") }); }} />
                {shown.review && <p role="alert" className="text-[11px] font-semibold text-rose-700">{shown.review}</p>}
              </>
            )}
          </Section>
        ) : (
          <>
            <Section title="1. Find customer or order">
              {linked ? (
                <div className="motion-enter rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs">
                  <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                    <Fact label="Customer" value={person?.name ?? order?.name ?? booking?.guestName} />
                    <Fact label="Customer ID" value={person?.code} />
                    <Fact label="Phone" value={person?.phone ?? order?.phone ?? booking?.guestPhone} />
                    <Fact label="Email" value={person?.email ?? order?.email} />
                    <Fact label="Order" value={order && `${order.orderNumber} · ${complaintStatusLabel(order.orderType)}`} />
                    <Fact label="Ordered" value={order && when(order.createdAt)} />
                    <Fact label="Table" value={order?.tableNumber ?? booking?.tableNumber} />
                    <Fact label="Waiter" value={order?.waiter} />
                    <Fact label="Kitchen" value={order?.stations.join(", ")} />
                    <Fact label="Booking" value={booking && when(booking.reservedFor ?? booking.createdAt)} />
                  </dl>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {order && <Button type="button" size="sm" variant="outline" onClick={() => { setOrder(null); set({ dishItem: "" }); if (!person) clearLinks(); }}>Change order</Button>}
                    <Button type="button" size="sm" variant="outline" onClick={clearLinks}><X className="h-3.5 w-3.5" />Clear customer</Button>
                  </div>
                </div>
              ) : null}
              {!order && !booking && <Finder key={person?.id ?? ""} onPerson={setPerson} onOrder={(id) => void chooseOrder(id)} onBooking={(b) => { setBooking(b); set({ contactName: b.guestName }); }} />}
            </Section>

            {duplicates.length > 0 && (
              <div role="alert" className="motion-enter rounded-xl border border-orange-300 bg-orange-50 p-3 text-xs text-orange-900">
                <p className="flex items-center gap-1.5 font-bold"><AlertTriangle className="h-4 w-4" />This may already be recorded</p>
                <ul className="mt-1.5 space-y-1.5">
                  {duplicates.map((d) => (
                    <li key={d.id} className="flex flex-wrap items-center justify-between gap-2">
                      <span>{d.reference} · {d.title ?? d.category} · {complaintStatusLabel(d.status)} · {onDay(d.createdAt)}</span>
                      {d.canOpen && <button type="button" className="font-semibold underline cursor-pointer" onClick={() => onOpen(d.id)}>View existing complaint</button>}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <Section title="2. Related information">
              <div className="grid gap-3 sm:grid-cols-2">
                {!person && !booking && (
                  <>
                    <Field label="Customer name" hint={linked ? undefined : "Leave empty for an unidentified guest."}>{(p) => <input {...p} maxLength={80} {...field("contactName")} className={FIELD} />}</Field>
                    <Field label="Phone">{(p) => <input {...p} type="tel" maxLength={30} {...field("contactPhone")} className={FIELD} />}</Field>
                    <Field label="Email" error={shown.contactEmail}>{(p) => <input {...p} type="email" {...field("contactEmail")} className={FIELD} />}</Field>
                  </>
                )}
                {!order && <Field label="Order number the customer gave" hint="Only when the order cannot be found above.">{(p) => <input {...p} maxLength={60} {...field("orderReference")} className={FIELD} />}</Field>}
                {order ? (
                  <Field label="Affected dish">
                    {(p) => (
                      <select {...p} {...field("dishItem")} className={FIELD}>
                        <option value="">The whole order</option>
                        {order.items.map((i) => <option key={i.id} value={i.id}>{i.quantity}× {i.name}</option>)}
                      </select>
                    )}
                  </Field>
                ) : <Field label="Affected dish">{(p) => <input {...p} maxLength={120} {...field("dishName")} className={FIELD} />}</Field>}
              </div>
              {(form.category || stations) && <p className="flex flex-wrap items-center gap-1.5 text-xs text-zinc-600">Department: {form.category && <Tag>{groupOfCategory(form.category)}</Tag>}{stations && <Tag>{stations}</Tag>}</p>}
            </Section>
          </>
        )}

        <Section title={fromReview ? "2. Complaint details" : "3. Complaint details"}>
          <Field label="Title" required error={shown.title}>{(p) => <input {...p} maxLength={140} {...field("title")} placeholder="For example: cold burger served" className={FIELD} />}</Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Category" required error={shown.category}>
              {(p) => (
                <select {...p} {...field("category")} className={FIELD}>
                  <option value="">Choose…</option>
                  {categories.map((g) => <optgroup key={g.group} label={g.group}>{g.items.map((name) => <option key={name}>{name}</option>)}</optgroup>)}
                </select>
              )}
            </Field>
            <Field label="Priority" required>{(p) => <select {...p} {...field("priority")} className={FIELD}>{COMPLAINT_PRIORITIES.map((v) => <option key={v} value={v}>{complaintStatusLabel(v)}</option>)}</select>}</Field>
          </div>
          {!fromReview && <Field label="What happened" required error={shown.description}>{(p) => <textarea {...p} rows={4} maxLength={4000} {...field("description")} className={FIELD} />}</Field>}
          <Field label="Attachments" hint="Up to 5 files, 1 MB each: JPG, PNG, WebP or PDF.">{(p) => <input {...p} type="file" multiple accept="image/jpeg,image/png,image/webp,application/pdf" onChange={(event) => { addFiles(event.target.files); event.target.value = ""; }} className={cn(FIELD, "file:mr-3 file:border-0 file:bg-transparent file:text-xs file:font-semibold")} />}</Field>
          {files.length > 0 && (
            <ul className="flex flex-wrap gap-1.5">{files.map((file, i) => (
              <li key={file.name + i} className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-100 px-2 py-1 text-[11px] text-zinc-700"><Paperclip className="h-3 w-3" />{file.name}<button type="button" aria-label={`Remove ${file.name}`} onClick={() => setFiles(files.filter((_, n) => n !== i))} className="cursor-pointer"><X className="h-3 w-3" /></button></li>
            ))}</ul>
          )}
        </Section>

        {!fromReview && (
          <Section title="4. Internal management">
            <Field label="Assigned staff">{(p) => <select {...p} {...field("assignedToId")} className={FIELD}><option value="">Not assigned yet</option>{staff.map((s) => <option key={s.id} value={s.id}>{s.name} ({complaintStatusLabel(s.role)})</option>)}</select>}</Field>
            <Field label="Confidential internal note" hint="Never shown to the customer.">{(p) => <textarea {...p} rows={2} maxLength={2000} {...field("internalNote")} className={cn(FIELD, "border-amber-200 bg-amber-50/40")} />}</Field>
            <label className="flex min-h-9 cursor-pointer items-center gap-2 text-xs font-semibold text-zinc-700"><input type="checkbox" checked={form.followUp} onChange={(event) => set({ followUp: event.target.checked })} className="h-4 w-4 accent-amber-600" />Follow-up required</label>
            {form.followUp && <Field label="Follow-up date" required error={shown.followUpAt} className="sm:max-w-xs">{(p) => <input {...p} type="datetime-local" {...field("followUpAt")} className={FIELD} />}</Field>}
          </Section>
        )}

        {problem && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-semibold text-rose-800">{problem}</p>}
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
          <Button type="submit" isLoading={busy}>Register Complaint</Button>
        </div>
      </form>
    </Modal>
  );
}

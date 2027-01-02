"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Field, FIELD, Section } from "@/features/complaints/parts";
import { call, messageOf, useFetched } from "@/features/complaints/request";
import { Check, useAction } from "@/features/loyalty/shared";
import { formatCurrency } from "@/lib/utils";
import { ORG_API } from "./shared";

interface Preview { branch: string; fee: number; km: number | null; problems: string[]; missing: string[]; before: number; discount: number; dishes: { name: string; price: number }[] }
const send = <T,>(action: string, data: object) => call<T>(`${ORG_API}/routing`, "POST", { action, data });

/** Hands a delivery nobody accepted yet to another branch. Shows nothing to somebody who works in one branch. */
export function MoveOrder({ deliveryId, currency, onMoved }: { deliveryId: string; currency: string; onMoved: () => void }) {
  const { data } = useFetched<{ current: string; branches: { id: string; name: string; kind: string; status: string }[] }>("/api/branches", []);
  const { busy, run } = useAction();
  const [toId, setTo] = useState("");
  const [reason, setReason] = useState("");
  const [agreed, setAgreed] = useState(false);
  const [found, setFound] = useState<{ toId: string; preview?: Preview; problem?: string } | null>(null);
  useEffect(() => {
    if (!toId) return;
    let open = true;
    send<Preview>("preview", { deliveryId, toId }).then((preview) => open && setFound({ toId, preview }), (error) => open && setFound({ toId, problem: messageOf(error) }));
    return () => { open = false; };
  }, [deliveryId, toId]);

  const others = data?.branches.filter((b) => b.id !== data.current && b.kind === "BRANCH" && b.status === "ACTIVE") ?? [];
  if (!others.length) return null;
  const answer = found?.toId === toId ? found : null;
  const ready = answer?.preview && !answer.preview.missing.length && !answer.preview.problems.length;
  const move = () => run(async () => { await send("move", { deliveryId, toId, reason, customerAgreed: true }); onMoved(); }, "The order moved to the other branch");
  return (
    <Section title="Move to another branch">
      <Field label="Branch">{(p) => <select {...p} value={toId} onChange={(e) => { setTo(e.target.value); setAgreed(false); }} className={FIELD}><option value="">Stay in this branch</option>{others.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select>}</Field>
      {toId && !answer && <p role="status" className="text-zinc-500">Checking the menu of that branch…</p>}
      {answer?.problem && <p role="alert" className="text-rose-700">{answer.problem}</p>}
      {!!answer?.preview?.missing.length && <p role="alert" className="text-rose-700">{answer.preview.branch} does not offer: {answer.preview.missing.join(", ")}.</p>}
      {answer?.preview?.problems.map((problem) => <p key={problem} role="alert" className="text-rose-700">{problem}</p>)}
      {toId && ready && (
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); void move(); }}>
          <p className="text-zinc-600">This order is {formatCurrency(answer.preview!.before, currency)} now. {answer.preview!.branch} charges its own prices: {answer.preview!.dishes.map((d) => `${d.name} ${formatCurrency(d.price, currency)}`).join(", ")}. Delivery from there costs {formatCurrency(answer.preview!.fee, currency)}{answer.preview!.km !== null && ` for ${answer.preview!.km} km`}.</p>
          {answer.preview!.discount > 0 && <p role="status" className="text-amber-800">The discount of {formatCurrency(answer.preview!.discount, currency)} stays behind. Points and vouchers go back to the customer, who can use them again.</p>}
          <Field label="Reason" required>{(p) => <input {...p} required minLength={3} maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} className={FIELD} />}</Field>
          <Check label="The customer agreed" hint="The price and the delivery time can change. The order here is cancelled and a new one starts there." checked={agreed} onChange={setAgreed} />
          <Button type="submit" size="sm" variant="secondary" isLoading={busy} disabled={!agreed}>Move the order</Button>
        </form>
      )}
    </Section>
  );
}

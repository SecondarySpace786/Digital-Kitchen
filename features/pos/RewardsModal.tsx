"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Gift, Ticket } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { formatCurrency } from "@/lib/utils";
import type { PosData } from "@/services/pos/catalog.service";
import type { Wallet } from "@/services/pos/rewards.service";
import type { Cart } from "./cart";
import { choice, field } from "./styles";

export function RewardsModal({ data, cart, busy, onClose, onChange, onClaim, onCustomer }: {
  data: PosData; cart: Cart; busy: boolean; onClose: () => void; onChange: (patch: Partial<Cart>) => void;
  onClaim: (rewardId: string) => Promise<string | null>; onCustomer: () => void;
}) {
  const [code, setCode] = useState(cart.couponCode);
  const [wallet, setWallet] = useState<Wallet | null>(null);
  const [problem, setProblem] = useState("");
  const customerId = cart.customer?.id;

  const load = useCallback(async () => {
    if (!customerId) return;
    const res = await fetch(`/api/pos?view=wallet&customerId=${customerId}`, { cache: "no-store" }).catch(() => null);
    if (!res?.ok) return setProblem("Could not load this customer's rewards.");
    setProblem("");
    setWallet(await res.json());
  }, [customerId]);
  useEffect(() => { void Promise.resolve().then(load); }, [load]);

  const mayUse = data.permissions.loyalty && cart.identityChecked && !wallet?.paused;
  const toggle = (id: string) => onChange({ voucherIds: cart.voucherIds.includes(id) ? cart.voucherIds.filter((v) => v !== id) : [...cart.voucherIds, id] });
  const claim = async (rewardId: string) => {
    const voucherId = await onClaim(rewardId);
    if (!voucherId) return;
    onChange({ voucherIds: [...cart.voucherIds, voucherId] });
    await load();
  };
  const money = (value: number) => formatCurrency(value, data.restaurant.currency);

  return (
    <Modal open onClose={onClose} title="Coupons and rewards" description="Discounts are worked out again when the order is placed."
      footer={<Button variant="secondary" onClick={onClose}>Done</Button>}>
      <div className="space-y-4 text-xs">
        <form className="flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); onChange({ couponCode: code.trim().toUpperCase() }); }}>
          <label className="min-w-0 flex-1 font-semibold text-zinc-600">Coupon code
            <input value={code} onChange={(e) => setCode(e.target.value)} maxLength={40} autoCapitalize="characters" className={`${field} mt-1 uppercase`} />
          </label>
          {cart.couponCode && cart.couponCode === code.trim().toUpperCase()
            ? <Button variant="outline" onClick={() => { setCode(""); onChange({ couponCode: "" }); }}>Remove</Button>
            : <Button type="submit" disabled={!code.trim()} leftIcon={<Ticket className="h-3.5 w-3.5" />}>Apply</Button>}
        </form>

        {!cart.customer && <p className="rounded-xl border border-dashed border-zinc-200 p-4 text-center text-zinc-500">Rewards and points belong to a customer. <button type="button" onClick={onCustomer} className="font-semibold text-amber-800 underline cursor-pointer">Choose a customer</button></p>}
        {problem && <p role="alert" className="font-semibold text-rose-600">{problem} <button type="button" className="underline cursor-pointer" onClick={() => void load()}>Try again</button></p>}
        {cart.customer && wallet && (
          <>
            <div className="rounded-xl border border-zinc-200 p-3">
              <p className="font-bold text-zinc-900">{wallet.name ?? "Guest"} · {wallet.points} points</p>
              <p className="text-zinc-500">{[wallet.number, wallet.level].filter(Boolean).join(" · ") || "Not a member yet. Joins with the first reward or finished order."}</p>
              {wallet.paused && <p className="mt-1 font-semibold text-rose-600">This membership is paused.</p>}
              {data.permissions.loyalty ? (
                <label className="mt-2 flex min-h-9 items-center gap-2 font-semibold text-zinc-700">
                  <input type="checkbox" checked={cart.identityChecked} onChange={(e) => onChange({ identityChecked: e.target.checked, ...(e.target.checked ? {} : { voucherIds: [], points: 0 }) })} />
                  I checked that this is the customer
                </label>
              ) : <p className="mt-2 text-zinc-500">You cannot use rewards for customers. Ask a manager.</p>}
            </div>

            {wallet.redeem.pointValue > 0 && (
              <label className="block font-semibold text-zinc-600">Use points as money ({money(wallet.redeem.pointValue)} each{wallet.redeem.minPoints > 1 && `, at least ${wallet.redeem.minPoints}`})
                <input type="number" min={0} max={wallet.points} value={cart.points || ""} disabled={!mayUse} onChange={(e) => onChange({ points: Math.max(0, Math.min(wallet.points, Math.trunc(Number(e.target.value)) || 0)) })} className={`${field} mt-1`} />
              </label>
            )}

            <fieldset>
              <legend className="mb-1.5 font-bold uppercase text-zinc-500">Ready to use</legend>
              <div className="space-y-1.5">
                {wallet.vouchers.map((v) => (
                  <button key={v.id} type="button" disabled={!mayUse} aria-pressed={cart.voucherIds.includes(v.id)} onClick={() => toggle(v.id)} className={`${choice(cart.voucherIds.includes(v.id))} flex w-full items-center justify-between gap-2 py-2 text-left disabled:opacity-50`}>
                    <span className="min-w-0 break-words">{v.name}</span>
                    <span className="shrink-0 text-[10px] font-medium text-zinc-500">{v.minOrder > 0 && `Orders over ${money(v.minOrder)} `}{v.expiresAt && `Until ${new Date(v.expiresAt).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}`}</span>
                  </button>
                ))}
                {!wallet.vouchers.length && <p className="text-zinc-500">Nothing yet.</p>}
              </div>
            </fieldset>

            {wallet.rewards.length > 0 && (
              <fieldset>
                <legend className="mb-1.5 font-bold uppercase text-zinc-500">Swap points</legend>
                <ul className="divide-y divide-zinc-100 rounded-xl border border-zinc-200">
                  {wallet.rewards.map((r) => (
                    <li key={r.id} className="flex items-center justify-between gap-2 px-3 py-2">
                      <span className="min-w-0"><span className="block font-bold break-words text-zinc-900">{r.name}</span>{r.problem && <span className="text-zinc-500">{r.problem}</span>}</span>
                      <span className="flex shrink-0 items-center gap-2"><Badge variant="warning">{r.points} pts</Badge>
                        <Button size="sm" variant="outline" disabled={!mayUse || busy || !!r.problem} aria-label={`Get ${r.name}`} onClick={() => void claim(r.id)} leftIcon={<Gift className="h-3 w-3" />}>Get</Button></span>
                    </li>
                  ))}
                </ul>
              </fieldset>
            )}
          </>
        )}
      </div>
    </Modal>
  );
}

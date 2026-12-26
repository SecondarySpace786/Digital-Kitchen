"use client";

import { useState } from "react";
import Link from "next/link";
import { Search } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import type { getCashierDashboardData } from "@/services/role-dashboards.service";
import { cn, formatCurrency } from "@/lib/utils";
import { PageHeader, linkButton, Section, StatGrid, TaskCard, useStaffAction } from "./workspace";

type CashierData = Awaited<ReturnType<typeof getCashierDashboardData>>;
type Bill = CashierData["bills"][number];

const METHODS = ["CASH", "CARD", "BANK_TRANSFER", "EASYPAISA", "JAZZCASH"] as const;

export function CashierDashboard({ data }: { data: CashierData }) {
  const { run, busyKey, refresh } = useStaffAction(["Order", "Payment"]);
  const [query, setQuery] = useState("");
  const [bill, setBill] = useState<Bill | null>(null);
  const money = (value: number) => formatCurrency(value, data.currency);

  const needle = query.trim().toLowerCase();
  const bills = data.bills.filter((b) =>
    `${b.orderNumber} ${b.place}`.toLowerCase().includes(needle)
  );

  return (
    <div className="space-y-5">
      <PageHeader title="Cashier Counter" description="Settle open bills and track today's collections." onRefresh={refresh} />
      <StatGrid
        stats={[
          { label: "Bills to settle", value: data.bills.length },
          { label: "Cash today", value: money(data.stats.cash) },
          { label: "Digital today", value: money(data.stats.digital) },
          { label: "Tips today", value: money(data.stats.tips) },
        ]}
      />

      <Input
        type="search"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder="Search by table or order number"
        aria-label="Search bills"
        leftIcon={<Search className="h-4 w-4" />}
      />

      <Section
        title="Open bills"
        count={bills.length}
        empty={needle ? "No bill matches that search." : "All bills are settled."}
        action={
          <Link href="/dashboard/payments" className="text-sm font-semibold text-amber-700 hover:underline">
            Receipts and history
          </Link>
        }
      >
        {bills.map((b) => (
          <TaskCard
            key={b.id}
            title={`${b.place} · ${money(b.remaining)}`}
            detail={`${b.orderNumber} · ${b.status.toLowerCase()}${b.paid ? ` · ${money(b.paid)} paid` : ""}`}
            urgency={b.status === "SERVED" ? "waiting" : "calm"}
          >
            <Button size="sm" variant="secondary" className="flex-1" onClick={() => setBill(b)}>
              Take payment
            </Button>
          </TaskCard>
        ))}
      </Section>

      <Modal open={!!bill} onClose={() => setBill(null)} title={bill ? `${bill.place} payment` : ""} size="sm">
        {bill && (
          <PaymentForm
            key={bill.id}
            bill={bill}
            money={money}
            busy={busyKey === bill.id}
            onSubmit={async (payment) => {
              const saved = await run(bill.id, {
                url: "/api/payments",
                method: "POST",
                body: { orderId: bill.id, ...payment },
                done: "Payment recorded",
              });
              if (saved) setBill(null);
            }}
          />
        )}
      </Modal>
    </div>
  );
}

function PaymentForm({
  bill,
  money,
  busy,
  onSubmit,
}: {
  bill: Bill;
  money: (value: number) => string;
  busy: boolean;
  onSubmit: (payment: { amount: number; tipAmount: number; method: string }) => void;
}) {
  const [method, setMethod] = useState<(typeof METHODS)[number]>("CASH");
  const [amount, setAmount] = useState(String(bill.remaining));
  const [tip, setTip] = useState("");
  const [received, setReceived] = useState("");

  const due = Number(amount) + Number(tip);
  const change = Number(received) - due;
  const valid = Number(amount) > 0 && Number(amount) <= bill.remaining + 0.01;

  return (
    <form
      className="space-y-3"
      onSubmit={(event) => {
        event.preventDefault();
        if (valid && !busy) onSubmit({ amount: Number(amount), tipAmount: Number(tip), method });
      }}
    >
      <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Payment method">
        {METHODS.map((option) => (
          <button
            key={option}
            type="button"
            role="radio"
            aria-checked={method === option}
            onClick={() => setMethod(option)}
            className={cn(linkButton, "capitalize", method === option && "border-zinc-900 bg-zinc-900 text-white hover:bg-zinc-800")}
          >
            {option.replaceAll("_", " ").toLowerCase()}
          </button>
        ))}
      </div>
      <Input label="Amount" hint="Lower it to split the bill" type="number" step="0.01" min="0" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
      <Input label="Tip" type="number" step="0.01" min="0" inputMode="decimal" value={tip} onChange={(e) => setTip(e.target.value)} />
      {method === "CASH" && (
        <Input label="Cash received" type="number" step="0.01" min="0" inputMode="decimal" value={received} onChange={(e) => setReceived(e.target.value)} />
      )}
      <p className="text-sm font-bold text-zinc-900" aria-live="polite">
        {method === "CASH" && received && change >= 0 ? `Change: ${money(change)}` : `To collect: ${money(due || 0)}`}
      </p>
      <Button type="submit" size="sm" variant="secondary" className="w-full" disabled={!valid} isLoading={busy}>
        Record payment
      </Button>
    </form>
  );
}

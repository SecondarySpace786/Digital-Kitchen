"use client";

import React, { useState } from "react";
import { OrderTrail } from "@/features/local-network/OrderTrail";
import { useHub, useHubAction, useHubData } from "@/features/local-network/hooks";
import { ChefHat, Printer } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { kitchenSlipHtml, slipHtml, type PaperWidth, type SlipData } from "@/lib/pos/receipt";

function print(html: string) {
  const page = window.open("", "_blank", "width=420,height=700");
  if (!page) return false;
  page.document.write(html);
  page.document.close();
  page.focus();
  page.print();
  return true;
}

/** Shows exactly what will print. Printing only reads, so it can never create another payment. */
export function SlipModal({ slip, width, duplicate, onClose, onBlocked }: {
  slip: SlipData; width: PaperWidth; duplicate: boolean; onClose: () => void; onBlocked: () => void;
}) {
  const { link } = useHub();
  const { value } = useHubData("printers", {});
  const { act, busy } = useHubAction();
  const [op] = useState(() => crypto.randomUUID());
  const receiptPrinter = value?.printers.find((p) => p.enabled && p.receipts);
  // The Hub prints each receipt once. A second one is a marked copy.
  const printAtHub = () => act("print", "print", { op, what: { kind: "receipt", slip }, again: duplicate }, `Sent to ${receiptPrinter!.name}`);
  const send = (html: string) => print(html) || onBlocked();
  return (
    <Modal
      open
      size="sm"
      onClose={onClose}
      title={slip.provisional ? (link.phase === "READY" ? "Provisional receipt" : "Saved on this device") : duplicate ? "Receipt (duplicate)" : "Receipt"}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>Done</Button>
          {slip.provisional && slip.items.length > 0 && <Button variant="outline" leftIcon={<ChefHat className="h-4 w-4" />} onClick={() => send(kitchenSlipHtml(slip, width))}>Kitchen ticket</Button>}
          {receiptPrinter && link.phase === "READY" && <Button variant="secondary" isLoading={busy === "print"} leftIcon={<Printer className="h-4 w-4" />} onClick={() => void printAtHub()}>{receiptPrinter.name}</Button>}
          {([58, 80] as const).map((paper) => (
            <Button key={paper} variant={paper === width ? "secondary" : "outline"} leftIcon={<Printer className="h-4 w-4" />} onClick={() => send(slipHtml(slip, paper, duplicate))}>
              {paper}mm
            </Button>
          ))}
        </>
      }
    >
      {slip.provisional && <OrderTrail localReference={slip.provisional} />}
      {slip.provisional && link.phase !== "READY" && (
        <p role="status" className="mb-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs font-semibold text-amber-800">
          Not sent yet. It is saved here as {slip.provisional} and goes to the server when the connection returns. {slip.items.length > 0 && "The kitchen screen does not show it, so print a kitchen ticket."}
        </p>
      )}
      <iframe title="Receipt preview" srcDoc={slipHtml(slip, width, duplicate)} className="h-[55vh] w-full rounded-xl border border-zinc-200 bg-white" />
    </Modal>
  );
}

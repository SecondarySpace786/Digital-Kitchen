"use client";

import React from "react";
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
  const send = (html: string) => print(html) || onBlocked();
  return (
    <Modal
      open
      size="sm"
      onClose={onClose}
      title={slip.provisional ? "Saved on this device" : duplicate ? "Receipt (duplicate)" : "Receipt"}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>Done</Button>
          {slip.provisional && slip.items.length > 0 && <Button variant="outline" leftIcon={<ChefHat className="h-4 w-4" />} onClick={() => send(kitchenSlipHtml(slip, width))}>Kitchen ticket</Button>}
          {([58, 80] as const).map((paper) => (
            <Button key={paper} variant={paper === width ? "secondary" : "outline"} leftIcon={<Printer className="h-4 w-4" />} onClick={() => send(slipHtml(slip, paper, duplicate))}>
              {paper}mm
            </Button>
          ))}
        </>
      }
    >
      {slip.provisional && (
        <p role="status" className="mb-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs font-semibold text-amber-800">
          Not sent yet. It is saved here as {slip.provisional} and goes to the server when the connection returns. {slip.items.length > 0 && "The kitchen screen does not show it, so print a kitchen ticket."}
        </p>
      )}
      <iframe title="Receipt preview" srcDoc={slipHtml(slip, width, duplicate)} className="h-[55vh] w-full rounded-xl border border-zinc-200 bg-white" />
    </Modal>
  );
}

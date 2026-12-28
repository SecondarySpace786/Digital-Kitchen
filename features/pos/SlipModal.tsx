"use client";

import React from "react";
import { Printer } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { slipHtml, type PaperWidth, type SlipData } from "@/lib/pos/receipt";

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
  const send = (paper: PaperWidth) => print(slipHtml(slip, paper, duplicate)) || onBlocked();
  return (
    <Modal
      open
      size="sm"
      onClose={onClose}
      title={duplicate ? "Receipt (duplicate)" : "Receipt"}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>Done</Button>
          {([58, 80] as const).map((paper) => (
            <Button key={paper} variant={paper === width ? "secondary" : "outline"} leftIcon={<Printer className="h-4 w-4" />} onClick={() => send(paper)}>
              {paper}mm
            </Button>
          ))}
        </>
      }
    >
      <iframe title="Receipt preview" srcDoc={slipHtml(slip, width, duplicate)} className="h-[55vh] w-full rounded-xl border border-zinc-200 bg-white" />
    </Modal>
  );
}

"use client";

import React from "react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import type { PosSettingsInput } from "@/lib/validations/pos";
import type { PosData } from "@/services/pos/catalog.service";
import { PosSettingsForm } from "./PosSettingsForm";

export function SettingsModal({ onClose, ...form }: {
  data: PosData; busy: boolean; onClose: () => void; onSave: (settings: PosSettingsInput) => void;
}) {
  return (
    <PosSettingsForm {...form} frame={(fields, save) => (
      <Modal open onClose={onClose} title="POS settings" description="Tax and service charge are set in Settings."
        footer={<><Button variant="outline" onClick={onClose}>Cancel</Button>{save}</>}>
        {fields}
      </Modal>
    )} />
  );
}

"use client";

import React, { useState } from "react";
import { CalendarClock, Play, Save } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/ToastProvider";
import { requestJson, requestWithProgress } from "./api";
import { Check, Field, fieldClass, Notice, Section } from "./parts";
import type { CreatedBackup, RunOperation, Schedule } from "./types";

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const RETENTION = [7, 15, 30];

export function ScheduleSection({
  initial,
  run,
  onSaved,
}: {
  initial: Schedule;
  run: RunOperation;
  onSaved: () => void;
}) {
  const { toast } = useToast();
  const [schedule, setSchedule] = useState(initial);
  const [customRetention, setCustomRetention] = useState(!RETENTION.includes(initial.retention));
  const [saving, setSaving] = useState(false);
  const set = <K extends keyof Schedule>(key: K, value: Schedule[K]) => setSchedule((s) => ({ ...s, [key]: value }));

  const save = async () => {
    setSaving(true);
    try {
      await requestJson("/schedule", "PUT", schedule);
      toast({ variant: "success", title: "Schedule saved" });
      onSaved();
    } catch (error) {
      toast({ variant: "error", title: "Could not save", description: (error as Error).message });
    } finally {
      setSaving(false);
    }
  };

  const backupNow = () =>
    run("Creating backup", async (onProgress) => {
      const backup = await requestWithProgress<CreatedBackup>(
        "",
        { format: schedule.format, includeFiles: schedule.includeFiles },
        onProgress
      );
      return (
        <Notice tone={backup.status === "ok" ? "success" : "warning"}>
          {backup.status === "ok" ? "Backup saved to private storage." : `Saved, but INCOMPLETE: ${backup.missingAssets.length} file(s) are missing.`}
        </Notice>
      );
    });

  const number = (key: "everyDays" | "dayOfMonth" | "retention", min: number, max: number) => (
    <input type="number" min={min} max={max} className={fieldClass} value={schedule[key]} onChange={(e) => set(key, Number(e.target.value))} />
  );

  return (
    <Section title="Automatic Backups" icon={<CalendarClock className="h-4 w-4" />}>
      <Check label="Back up automatically" checked={schedule.enabled} onChange={(on) => set("enabled", on)} />
      <div className="mt-3 grid gap-2 sm:grid-cols-3">
        <Field label="Frequency">
          <select className={fieldClass} value={schedule.frequency} onChange={(e) => set("frequency", e.target.value as Schedule["frequency"])}>
            <option value="daily">Daily</option>
            <option value="weekly">Weekly</option>
            <option value="monthly">Monthly</option>
            <option value="custom">Custom</option>
          </select>
        </Field>
        {schedule.frequency === "weekly" && (
          <Field label="Day">
            <select className={fieldClass} value={schedule.weekday} onChange={(e) => set("weekday", Number(e.target.value))}>
              {DAYS.map((day, i) => <option key={day} value={i}>{day}</option>)}
            </select>
          </Field>
        )}
        {schedule.frequency === "monthly" && <Field label="Day of month (1-28)">{number("dayOfMonth", 1, 28)}</Field>}
        {schedule.frequency === "custom" && <Field label="Every N days">{number("everyDays", 1, 90)}</Field>}
        <Field label="Preferred time (restaurant timezone)">
          <input type="time" className={fieldClass} value={schedule.time} onChange={(e) => set("time", e.target.value)} />
        </Field>
        <Field label="Format">
          <select className={fieldClass} value={schedule.format} onChange={(e) => set("format", e.target.value as Schedule["format"])}>
            <option value="zip">Complete (.zip)</option>
            <option value="json">Data only (.json)</option>
          </select>
        </Field>
        <Field label="Keep">
          <select
            className={fieldClass}
            value={customRetention ? "custom" : schedule.retention}
            onChange={(e) => {
              setCustomRetention(e.target.value === "custom");
              if (e.target.value !== "custom") set("retention", Number(e.target.value));
            }}
          >
            {RETENTION.map((n) => <option key={n} value={n}>Last {n} backups</option>)}
            <option value="custom">Custom</option>
          </select>
        </Field>
        {customRetention && <Field label="Number to keep">{number("retention", 1, 100)}</Field>}
      </div>
      <div className="mt-3">
        <Check label="Include images and files (.zip only)" checked={schedule.includeFiles} disabled={schedule.format !== "zip"} onChange={(on) => set("includeFiles", on)} />
      </div>
      <p className="mt-2 text-[11px] text-zinc-500">
        The server checks once a day, so a backup runs at the first check after your preferred time.
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button size="sm" isLoading={saving} onClick={() => void save()}>
          <Save className="h-4 w-4" /> Save schedule
        </Button>
        <Button size="sm" variant="outline" onClick={() => void backupNow()}>
          <Play className="h-4 w-4" /> Back up now
        </Button>
      </div>
    </Section>
  );
}

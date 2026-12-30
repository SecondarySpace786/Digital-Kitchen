"use client";

import React, { useState } from "react";
import { Crown, Users } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { GuestApiError, useGuest } from "../guest-context";
import { CARD, FIELD } from "../parts";
import type { GroupState } from "../useGroup";

/** Joining, leaving and running the table's group order. */
export function GroupCard({ state, name, onJoined }: { state: GroupState; name: string; onJoined: (name: string) => Promise<void> }) {
  const { t, joinVisit, attempt, data } = useGuest();
  const { group, act, inGroup } = state;
  const [typed, setTyped] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [leaving, setLeaving] = useState(false);
  if (!data.cx.groupOrderingEnabled || !group || !["MEMBER", "OPEN"].includes(data.access)) return null;
  const myName = typed ?? name;

  const run = async (work: () => Promise<unknown>) => {
    setBusy(true);
    await attempt(work);
    setBusy(false);
  };

  if (group.me?.status === "PENDING") {
    return <p className={`${CARD} flex items-center gap-2 text-xs font-semibold text-amber-900`}><Users className="h-4 w-4 text-amber-600" />{t("groupWaiting")}</p>;
  }

  if (!inGroup) {
    return (
      <form
        className={CARD}
        onSubmit={(event) => {
          event.preventDefault();
          void run(async () => {
            const join = () => act({ action: "join", name: myName.trim() });
            // A friend may have started the visit after this screen opened, so this phone joins it first.
            await join().catch(async (error) => {
              if (!(error instanceof GuestApiError) || error.code !== "JOIN_FIRST") throw error;
              await joinVisit();
              return join();
            });
            await onJoined(myName.trim());
          });
        }}
      >
        <h2 className="flex items-center gap-2 text-sm font-bold text-zinc-900"><Users className="h-4 w-4 text-amber-600" />{t("groupTitle")}</h2>
        <p className="mt-0.5 text-xs text-zinc-500">{t("groupText")}</p>
        <div className="mt-3 flex gap-2">
          <input required maxLength={40} value={myName} onChange={(event) => setTyped(event.target.value)} placeholder={t("yourName")} aria-label={t("yourName")} className={FIELD} />
          <Button type="submit" isLoading={busy} disabled={!myName.trim()}>{t("groupJoin")}</Button>
        </div>
      </form>
    );
  }

  const { me, participants } = group;
  const pill = "rounded-lg px-2 py-1.5 text-[11px] font-semibold cursor-pointer disabled:opacity-50";
  return (
    <section className={CARD}>
      <div className="flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-sm font-bold text-zinc-900"><Users className="h-4 w-4 text-amber-600" />{t("groupTitle")}</h2>
        <button type="button" className={`${pill} text-rose-700 hover:bg-rose-50`} onClick={() => setLeaving(true)}>{t("groupLeave")}</button>
      </div>
      {leaving && (
        <div className="motion-enter mt-2 rounded-xl bg-rose-50 p-3 text-xs text-rose-900">
          <p>{t("leaveWarning")}</p>
          <div className="mt-2 flex gap-2">
            <Button size="sm" variant="danger" isLoading={busy} onClick={() => void run(async () => { await act({ action: "leave" }); setLeaving(false); })}>{t("groupLeave")}</Button>
            <Button size="sm" variant="outline" onClick={() => setLeaving(false)}>{t("cancel")}</Button>
          </div>
        </div>
      )}
      <ul className="mt-2 divide-y divide-zinc-100">
        {participants.map((person) => (
          <li key={person.id} className="flex flex-wrap items-center justify-between gap-2 py-1.5 text-xs">
            <span className="flex min-w-0 items-center gap-1.5 font-semibold text-zinc-800">
              {person.isOrganizer && <Crown className="h-3.5 w-3.5 text-amber-600" aria-label={t("organizer")} />}
              <span className="break-words">{person.name}</span>
              {person.id === me?.id && <span className="font-normal text-zinc-500">({t("you")})</span>}
              {person.status === "PENDING" && <span className="font-normal text-amber-700">{t("pending")}</span>}
            </span>
            {me?.isOrganizer && person.id !== me.id && (
              <span className="flex gap-1">
                {person.status === "PENDING"
                  ? <button type="button" disabled={busy} className={`${pill} bg-emerald-100 text-emerald-800`} onClick={() => void run(() => act({ action: "admit", participantId: person.id }))}>{t("admit")}</button>
                  : <button type="button" disabled={busy} className={`${pill} bg-zinc-100 text-zinc-700`} onClick={() => void run(() => act({ action: "organizer", participantId: person.id }))}>{t("makeOrganizer")}</button>}
                <button type="button" disabled={busy} className={`${pill} bg-rose-50 text-rose-700`} onClick={() => void run(() => act({ action: "remove", participantId: person.id }))}>{t("remove")}</button>
              </span>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

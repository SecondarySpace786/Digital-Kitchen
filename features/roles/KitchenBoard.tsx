"use client";

import { useEffect, useRef, useState } from "react";
import { Maximize2, Volume2, VolumeX } from "lucide-react";
import { Button } from "@/components/ui/Button";
import type { listRestaurantOrders } from "@/services/operations.service";
import { useDueTickets } from "@/features/kitchen/useDueTickets";
import { AttentionBadge } from "@/features/complaints/Attention";
import { placeLabel } from "@/lib/order-place";
import { PageHeader, Section, TaskCard, useStaffAction } from "./workspace";

type Ticket = Awaited<ReturnType<typeof listRestaurantOrders>>[number];

const LANES = [
  { title: "New", status: "APPROVED", next: "PREPARING", action: "Start cooking", empty: "No new tickets." },
  { title: "Preparing", status: "PREPARING", next: "READY", action: "Ready", empty: "Nothing on the pass yet." },
  { title: "Ready", status: "READY", next: null, action: "", empty: "Nothing waiting for pickup." },
] as const;

const DELAYED_AFTER_MINUTES = 15;

function beep() {
  const audio = new AudioContext();
  const tone = audio.createOscillator();
  tone.frequency.value = 880;
  tone.connect(audio.destination);
  tone.start();
  tone.stop(audio.currentTime + 0.2);
  tone.onended = () => void audio.close();
}

/** Beeps when a ticket appears that was not on the board before. */
function useNewTicketSound(tickets: Ticket[], enabled: boolean) {
  const seen = useRef<Set<string> | null>(null);
  useEffect(() => {
    const incoming = tickets.filter((t) => t.status === "APPROVED").map((t) => t.id);
    if (enabled && seen.current && incoming.some((id) => !seen.current!.has(id))) beep();
    seen.current = new Set([...(seen.current ?? []), ...incoming]);
  }, [tickets, enabled]);
}

export function KitchenBoard({ tickets: all }: { tickets: Ticket[] }) {
  const tickets = useDueTickets(all);
  const { run, busyKey, refresh } = useStaffAction(["Order", "OrderItem", "DeliveryJob"]);
  const [sound, setSound] = useState(false);
  const board = useRef<HTMLDivElement>(null);
  useNewTicketSound(tickets, sound);

  return (
    <div ref={board} className="space-y-4 overflow-y-auto bg-[#f8f7f4] fullscreen:p-6">
      <PageHeader title="Kitchen Display" description="New, preparing and ready tickets for your station." onRefresh={refresh}>
        <Button size="sm" variant="outline" onClick={() => setSound(!sound)} aria-pressed={sound} leftIcon={sound ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}>
          {sound ? "Sound on" : "Sound off"}
        </Button>
        <Button size="sm" variant="outline" onClick={() => void board.current?.requestFullscreen()} leftIcon={<Maximize2 className="h-3.5 w-3.5" />}>
          Full screen
        </Button>
      </PageHeader>

      <div className="grid gap-4 lg:grid-cols-3">
        {LANES.map((lane) => {
          // Oldest first: the list arrives newest first.
          const queue = tickets.filter((t) => t.status === lane.status).reverse();
          return (
            <Section key={lane.status} layout="space-y-3" title={lane.title} count={queue.length} empty={lane.empty}>
              {queue.map((ticket) => (
                <TaskCard
                  key={ticket.id}
                  title={`${placeLabel(ticket.orderType, ticket.table?.number)} · ${ticket.orderNumber}`}
                  since={ticket.createdAt}
                  lateAfter={lane.next ? DELAYED_AFTER_MINUTES : undefined}
                  urgency={lane.next ? "waiting" : "ready"}
                  detail={
                    <>
                      <AttentionBadge orderId={ticket.id} />
                      <ul className="mt-1 space-y-1">
                        {ticket.items.map((item) => (
                          <li key={item.id} className="text-sm text-zinc-900">
                            <span className="font-extrabold">{item.quantity} ×</span> {item.nameSnapshot}
                            {item.options && <span className="block text-xs text-zinc-600">{item.options}</span>}
                            {item.notes && <span className="block text-xs font-semibold text-amber-800">{item.notes}</span>}
                          </li>
                        ))}
                      </ul>
                      {ticket.notes && <p className="mt-1 font-semibold text-amber-800">{ticket.notes}</p>}
                    </>
                  }
                >
                  {lane.next && (
                    <Button
                      size="sm"
                      variant="secondary"
                      className="flex-1"
                      isLoading={busyKey === ticket.id}
                      onClick={() =>
                        void run(ticket.id, {
                          url: `/api/orders/${ticket.id}`,
                          body: { status: lane.next },
                          done: `${ticket.orderNumber} ${lane.next.toLowerCase()}`,
                        })
                      }
                    >
                      {lane.action}
                    </Button>
                  )}
                </TaskCard>
              ))}
            </Section>
          );
        })}
      </div>
    </div>
  );
}

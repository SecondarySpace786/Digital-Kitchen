"use client";

import React, { useState } from "react";
import { Brain, Gamepad2, Grid3X3, Pause, Play, Trophy, Users } from "lucide-react";
import { Button } from "@/components/ui/Button";
import type { TextKey } from "@/lib/cx/i18n";
import { cn } from "@/lib/utils";
import { PUZZLES, QUESTIONS } from "../games";
import { useGuest, type GuestData } from "../guest-context";
import { CARD, Empty, FIELD } from "../parts";
import { useStored } from "../useStored";

type GameType = "TIC_TAC_TOE" | "TRIVIA" | "WORD_DUEL";
type Session = GuestData["gameSessions"][number];
interface Solo { id: string; type: "TRIVIA" | "WORD_DUEL"; step: number; score: number; paused: boolean }

/** Winners are saved in English and shown in the guest's language. */
function useWinner() {
  const { t } = useGuest();
  return (label: string) => {
    const winner = label.match(/^(Table|Player) (.+) Wins!$/);
    if (winner) return t("wins", { who: winner[1] === "Table" ? t("table", { n: winner[2] }) : winner[2] });
    return label === "Draw Match" ? t("draw") : label.replace(/^Table [^:]+: /, "").replace(" Words", "");
  };
}

function SoloGame({ solo, save, onFinish }: { solo: Solo; save: (solo: Solo) => void; onFinish: (score: number, total: number) => void }) {
  const { t, lang } = useGuest();
  const [guess, setGuess] = useState("");
  const [result, setResult] = useState("");
  const quiz = solo.type === "TRIVIA";
  const total = quiz ? QUESTIONS.length : PUZZLES.length;

  const answer = (right: boolean, correctText: string) => {
    setResult(right ? t("correct") : t("answerWas", { text: correctText }));
    const score = solo.score + Number(right);
    if (solo.step + 1 === total) onFinish(score, total);
    else save({ ...solo, step: solo.step + 1, score });
  };

  return (
    <section className="rounded-2xl border-2 border-amber-300 bg-amber-50/60 p-4 shadow-xs">
      <div className="flex items-center justify-between gap-2 text-xs font-bold text-amber-900">
        <span>{t(`g_${solo.type}` as TextKey)} · {t("questionOf", { n: solo.step + 1, m: total })}</span>
        <span className="flex items-center gap-2">{t("score", { n: solo.score })}
          <button type="button" onClick={() => save({ ...solo, paused: !solo.paused })} className="inline-flex min-h-9 items-center gap-1 rounded-lg bg-white px-2.5 cursor-pointer">
            {solo.paused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}{solo.paused ? t("resumeGame") : t("pauseGame")}
          </button>
        </span>
      </div>
      {solo.paused ? <p className="py-6 text-center text-sm font-semibold text-zinc-600">{t("paused")}</p> : quiz ? (
        <>
          <p className="mt-2 text-sm font-bold text-zinc-900">{QUESTIONS[solo.step].q[lang]}</p>
          <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
            {QUESTIONS[solo.step].options.map((option, i) => (
              <button key={option.en} type="button" onClick={() => answer(i === QUESTIONS[solo.step].answer, QUESTIONS[solo.step].options[QUESTIONS[solo.step].answer][lang])} className="min-h-11 rounded-xl border border-amber-200 bg-white px-3 py-2 text-start text-xs font-semibold text-zinc-800 hover:bg-amber-100 cursor-pointer">{option[lang]}</button>
            ))}
          </div>
        </>
      ) : (
        <form onSubmit={(event) => { event.preventDefault(); answer(guess.trim().toUpperCase() === PUZZLES[solo.step].word, PUZZLES[solo.step].word); setGuess(""); }}>
          <p dir="ltr" className="mt-2 font-mono text-lg font-bold tracking-widest text-zinc-900">{PUZZLES[solo.step].letters}</p>
          <p className="mt-1 text-xs text-zinc-600">{t("hint", { text: PUZZLES[solo.step].hint[lang] })}</p>
          <div className="mt-3 flex gap-2">
            <input required dir="ltr" value={guess} onChange={(event) => setGuess(event.target.value)} placeholder={t("yourAnswer")} aria-label={t("yourAnswer")} className={cn(FIELD, "uppercase")} />
            <Button type="submit">{t("check")}</Button>
          </div>
        </form>
      )}
      {result && !solo.paused && <p role="status" className="mt-2 text-xs font-semibold text-zinc-700">{result}</p>}
    </section>
  );
}

function Board({ game, busy, onMove }: { game: Session; busy: boolean; onMove: (cell: number) => void }) {
  const { t } = useGuest();
  const { board, turn } = (game.state ?? {}) as { board?: (string | null)[]; turn?: string };
  if (!Array.isArray(board)) return null;
  return (
    <div className="mt-3">
      {game.status === "ACTIVE" && <p className="mb-2 text-center text-xs font-semibold text-zinc-700">{t("turnOf", { who: turn ?? "X" })}</p>}
      <div dir="ltr" className="mx-auto grid max-w-[210px] grid-cols-3 gap-2">
        {board.map((cell, i) => (
          <button key={i} type="button" aria-label={`${i + 1}${cell ? `: ${cell}` : ""}`} disabled={game.status !== "ACTIVE" || !!cell || busy} onClick={() => onMove(i)}
            className={cn("flex h-16 items-center justify-center rounded-xl border text-xl font-black", cell === "X" ? "border-amber-300 bg-amber-50 text-amber-700" : cell === "O" ? "border-sky-300 bg-sky-50 text-sky-700" : "border-zinc-200 bg-zinc-50 hover:bg-zinc-100")}>
            {cell}
          </button>
        ))}
      </div>
    </div>
  );
}

const NO_GAME: Solo | null = null;

export function GamesPanel() {
  const { t, data, api, attempt, refresh, token, clock } = useGuest();
  const winner = useWinner();
  // Kept on this phone, so a quiz continues after a refresh or a look at the menu.
  const [solo, setSolo] = useStored<Solo | null>(`tableos_game_${token}`, NO_GAME);
  const [busy, setBusy] = useState("");
  const { id: tableId, tableNumber } = data.table;

  if (!data.cx.gamesEnabled) return <Empty title={t("serviceOff")} />;
  if (data.access !== "MEMBER") return <Empty title={t("joinToPlay")} />;

  const mine = data.gameSessions.filter((g) => g.hostTableId === tableId || g.guestTableId === tableId);
  const playing = mine.filter((g) => ["ACTIVE", "WAITING"].includes(g.status) && (g.gameType === "TIC_TAC_TOE" || g.id === solo?.id));
  const done = mine.filter((g) => g.status === "FINISHED");
  const challenges = data.gameSessions.filter((g) => g.mode === "CROSS_TABLE" && g.status === "WAITING" && g.hostTableId !== tableId);
  const current = solo && playing.some((g) => g.id === solo.id) ? solo : null;

  const start = async (gameType: GameType, mode: "SAME_TABLE" | "CROSS_TABLE" = "SAME_TABLE") => {
    setBusy(gameType + mode);
    await attempt(async () => {
      const { game } = await api<{ game: { id: string } }>("/games", "POST", { gameType, mode });
      if (gameType !== "TIC_TAC_TOE") setSolo({ id: game.id, type: gameType, step: 0, score: 0, paused: false });
      await refresh();
    });
    setBusy("");
  };
  const act = async (id: string, body: object) => {
    setBusy(id);
    await attempt(() => api(`/games/${id}`, "PATCH", body));
    await refresh();
    setBusy("");
  };
  const versus = (g: Session) => (g.mode === "CROSS_TABLE" ? `${t("table", { n: g.hostTableNumber })} – ${g.guestTableNumber ? t("table", { n: g.guestTableNumber }) : "?"}` : t("sameTable"));

  return (
    <div className="space-y-4">
      <section className={CARD}>
        <h2 className="flex items-center gap-2 text-sm font-bold text-zinc-900"><Gamepad2 className="h-4 w-4 text-amber-600" />{t("gamesTitle")}</h2>
        <p className="mt-0.5 text-xs text-zinc-500">{t("gamesText")}</p>
        <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-3">
            <p className="flex items-center gap-2 text-xs font-semibold text-zinc-900"><Grid3X3 className="h-4 w-4 text-amber-600" />{t("g_TIC_TAC_TOE")}</p>
            <p className="mt-1 text-[11px] text-zinc-500">{t("tttText")}</p>
            <div className="mt-2.5 flex flex-wrap gap-2">
              <Button size="sm" className="h-9 flex-1" disabled={!!busy} onClick={() => void start("TIC_TAC_TOE")}>{t("sameTable")}</Button>
              <Button size="sm" variant="outline" className="h-9 flex-1" disabled={!!busy} onClick={() => void start("TIC_TAC_TOE", "CROSS_TABLE")}><Users className="h-3.5 w-3.5" />{t("crossTable")}</Button>
            </div>
          </div>
          <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-3">
            <p className="flex items-center gap-2 text-xs font-semibold text-zinc-900"><Brain className="h-4 w-4 text-emerald-600" />{t("g_TRIVIA")} · {t("g_WORD_DUEL")}</p>
            <p className="mt-1 text-[11px] text-zinc-500">{t("brainText")}</p>
            <div className="mt-2.5 flex flex-wrap gap-2">
              <Button size="sm" className="h-9 flex-1" disabled={!!busy} onClick={() => void start("TRIVIA")}>{t("g_TRIVIA")}</Button>
              <Button size="sm" variant="outline" className="h-9 flex-1" disabled={!!busy} onClick={() => void start("WORD_DUEL")}>{t("g_WORD_DUEL")}</Button>
            </div>
          </div>
        </div>
      </section>

      {current && (
        <SoloGame
          key={current.id}
          solo={current}
          save={setSolo}
          onFinish={(score, total) => {
            setSolo(null);
            void act(current.id, { action: "FINISH", state: { score, total }, winnerLabel: `Table ${tableNumber}: ${score}/${total}` });
          }}
        />
      )}

      {challenges.length > 0 && (
        <section className="rounded-2xl border border-amber-200 bg-amber-50/50 p-4">
          <h3 className="text-xs font-bold uppercase tracking-wider text-amber-900">{t("openChallenges")}</h3>
          {challenges.map((g) => (
            <div key={g.id} className="mt-2 flex items-center justify-between rounded-xl border border-amber-200 bg-white px-3 py-2 text-xs font-bold text-zinc-900">
              {t(`g_${g.gameType}` as TextKey)} · {t("table", { n: g.hostTableNumber })}
              <Button size="sm" isLoading={busy === g.id} onClick={() => void act(g.id, { action: "JOIN" })}>{t("play")}</Button>
            </div>
          ))}
        </section>
      )}

      {playing.filter((g) => g.gameType === "TIC_TAC_TOE").map((g) => (
        <section key={g.id} className={CARD}>
          <p className="text-xs font-bold text-zinc-900">{t("g_TIC_TAC_TOE")} · {versus(g)}</p>
          {g.status === "WAITING" ? <p className="mt-1 text-xs text-amber-800">{t("waitingTable")}</p> : <Board game={g} busy={busy === g.id} onMove={(cellIndex) => void act(g.id, { action: "MOVE", cellIndex })} />}
        </section>
      ))}

      {done.length > 0 && (
        <section className={CARD}>
          <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-500">{t("gameHistory")}</h3>
          <ul className="mt-2 space-y-1.5 text-xs">
            {done.slice(0, 10).map((g) => (
              <li key={g.id} className="flex items-center justify-between gap-2 rounded-xl bg-zinc-50 px-3 py-2">
                <span>{t(`g_${g.gameType}` as TextKey)} · {versus(g)} · {clock(g.updatedAt)}</span>
                <span className="inline-flex shrink-0 items-center gap-1 font-bold text-amber-800"><Trophy className="h-3.5 w-3.5 text-amber-600" />{winner(g.winnerLabel ?? t("finished"))}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

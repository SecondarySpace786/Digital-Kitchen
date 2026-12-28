"use client";

import { TimeAgo } from "@/components/ui/TimeAgo";
import React, { useState } from "react";
import {
  Brain,
  Gamepad2,
  Grid3X3,
  History,
  RefreshCw,
  Sparkles,
  Trophy,
  Users,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/ToastProvider";
import { cn } from "@/lib/utils";

export interface GuestGameSessionItem {
  id: string;
  gameType: string;
  mode: string;
  status: string;
  hostTableId: string;
  hostTableNumber: string;
  guestTableId: string | null;
  guestTableNumber: string | null;
  state: unknown;
  winnerLabel: string | null;
  updatedAt: string;
}

const TRIVIA_QUESTIONS = [
  {
    q: "Which country is the birthplace of Espresso?",
    options: ["France", "Italy", "Brazil", "Turkey"],
    answer: 1,
  },
  {
    q: "What gives Margherita pizza its red, white, and green colors?",
    options: [
      "Pepperoni, Cheddar, Spinach",
      "Tomato, Mozzarella, Basil",
      "Salsa, Cream, Parsley",
      "Paprika, Feta, Mint",
    ],
    answer: 1,
  },
  {
    q: "Which spice is the most expensive by weight in the world?",
    options: ["Cardamom", "Vanilla", "Saffron", "Cinnamon"],
    answer: 2,
  },
  {
    q: "What temperature range is ideal for steaming milk for a latte?",
    options: ["35-40°C", "60-65°C", "85-90°C", "100°C"],
    answer: 1,
  },
  {
    q: "Which fruit is guacamole primarily made from?",
    options: ["Mango", "Avocado", "Kiwi", "Lime"],
    answer: 1,
  },
];

const WORD_PUZZLES = [
  { word: "ESPRESSO", scrambled: "S S E P R O E S", hint: "Rich Italian coffee shot" },
  { word: "TIRAMISU", scrambled: "U S I M A R I T", hint: "Classic coffee-flavored dessert" },
  { word: "CROISSANT", scrambled: "S A N T C R O I S", hint: "Flaky buttery French pastry" },
  { word: "MOZZARELLA", scrambled: "L A Z Z O M E R A L", hint: "Stretchy pizza cheese" },
];

export function GuestGamesPanel({
  slug,
  token,
  tableId,
  tableNumber,
  sessions,
  onRefresh,
}: {
  slug: string;
  token: string;
  tableId: string;
  tableNumber: string;
  sessions: GuestGameSessionItem[];
  onRefresh: () => Promise<void>;
}) {
  const { toast } = useToast();
  const [creating, setCreating] = useState(false);
  const [actingGameId, setActingGameId] = useState<string | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);

  // Local interactive Trivia state
  const [activeTriviaId, setActiveTriviaId] = useState<string | null>(null);
  const [triviaIdx, setTriviaIdx] = useState(0);
  const [triviaScore, setTriviaScore] = useState(0);

  // Local interactive Word Duel state
  const [activeWordId, setActiveWordId] = useState<string | null>(null);
  const [wordIdx, setWordIdx] = useState(0);
  const [wordGuess, setWordGuess] = useState("");
  const [wordScore, setWordScore] = useState(0);

  const startGame = async (
    gameType: "TIC_TAC_TOE" | "TRIVIA" | "WORD_DUEL",
    mode: "SAME_TABLE" | "CROSS_TABLE"
  ) => {
    setCreating(true);
    try {
      const res = await fetch(`/api/public/r/${slug}/t/${token}/games`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ gameType, mode }),
      });
      const payload = await res.json();
      if (!res.ok) {
        toast({
          variant: "error",
          title: "Could not start game",
          description: payload?.error?.message ?? "Please try again.",
        });
        return;
      }

      if (gameType === "TRIVIA") {
        setActiveTriviaId(payload.game.id);
        setTriviaIdx(0);
        setTriviaScore(0);
      } else if (gameType === "WORD_DUEL") {
        setActiveWordId(payload.game.id);
        setWordIdx(0);
        setWordGuess("");
        setWordScore(0);
      }

      await onRefresh();
      toast({
        variant: "success",
        title:
          mode === "CROSS_TABLE"
            ? "Cross-table challenge posted!"
            : "Game started!",
        description:
          mode === "CROSS_TABLE"
            ? "Waiting for another table to join."
            : "Have fun while your food is prepared!",
      });
    } catch {
      toast({
        variant: "error",
        title: "Network error",
        description: "Unable to start game right now.",
      });
    } finally {
      setCreating(false);
    }
  };

  const gameAction = async (
    gameId: string,
    body: {
      action: "JOIN" | "MOVE" | "FINISH";
      cellIndex?: number;
      state?: Record<string, unknown>;
      winnerLabel?: string;
    }
  ) => {
    setActingGameId(gameId);
    try {
      const res = await fetch(
        `/api/public/r/${slug}/t/${token}/games/${gameId}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      );
      const payload = await res.json();
      if (!res.ok) {
        toast({
          variant: "error",
          title: "Action failed",
          description: payload?.error?.message ?? "Try again.",
        });
        return;
      }
      await onRefresh();
    } finally {
      setActingGameId(null);
    }
  };

  const handleTriviaAnswer = async (optionIdx: number) => {
    const q = TRIVIA_QUESTIONS[triviaIdx];
    const nextScore = triviaScore + (optionIdx === q.answer ? 1 : 0);
    setTriviaScore(nextScore);

    if (triviaIdx + 1 < TRIVIA_QUESTIONS.length) {
      setTriviaIdx((i) => i + 1);
    } else if (activeTriviaId) {
      await gameAction(activeTriviaId, {
        action: "FINISH",
        state: { score: nextScore, total: TRIVIA_QUESTIONS.length },
        winnerLabel: `Table ${tableNumber}: ${nextScore}/${TRIVIA_QUESTIONS.length}`,
      });
      toast({
        variant: "success",
        title: `Trivia Finished! Score: ${nextScore}/${TRIVIA_QUESTIONS.length}`,
      });
      setActiveTriviaId(null);
    }
  };

  const handleWordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const puzzle = WORD_PUZZLES[wordIdx];
    const correct = wordGuess.trim().toUpperCase() === puzzle.word;
    const nextScore = wordScore + (correct ? 1 : 0);
    if (correct) {
      toast({ variant: "success", title: `Correct! ${puzzle.word}` });
    } else {
      toast({
        variant: "error",
        title: `Answer was ${puzzle.word}`,
      });
    }
    setWordScore(nextScore);
    setWordGuess("");

    if (wordIdx + 1 < WORD_PUZZLES.length) {
      setWordIdx((i) => i + 1);
    } else if (activeWordId) {
      await gameAction(activeWordId, {
        action: "FINISH",
        state: { score: nextScore, total: WORD_PUZZLES.length },
        winnerLabel: `Table ${tableNumber}: ${nextScore}/${WORD_PUZZLES.length} Words`,
      });
      setActiveWordId(null);
    }
  };

  const waitingCrossTable = sessions.filter(
    (s) => s.mode === "CROSS_TABLE" && s.status === "WAITING"
  );
  const myGames = sessions.filter(
    (s) => s.hostTableId === tableId || s.guestTableId === tableId
  );
  const activeMyGames = myGames.filter(
    (g) => g.status === "ACTIVE" || g.status === "WAITING"
  );
  const pastMyGames = myGames.filter(
    (g) => g.status !== "ACTIVE" && g.status !== "WAITING"
  );
  const visibleMyGames = [...activeMyGames, ...pastMyGames.slice(0, 3)];

  return (
    <div className="space-y-4">
      {/* Game Launcher */}
      <div className="rounded-2xl border border-zinc-200 bg-white p-4 shadow-xs">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="flex items-center gap-2 text-sm font-bold text-zinc-900">
              <Gamepad2 className="h-4 w-4 text-amber-600" />
              Table Games Lounge
            </h2>
            <p className="mt-0.5 text-xs text-zinc-500">
              Play at Table {tableNumber} or challenge another table while
              waiting for your order!
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {pastMyGames.length > 0 && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => setHistoryOpen(true)}
                leftIcon={<History className="h-3.5 w-3.5" />}
              >
                History ({pastMyGames.length})
              </Button>
            )}
            <Button
              size="sm"
              variant="outline"
              onClick={() => void onRefresh()}
              aria-label="Refresh games"
            >
              <RefreshCw className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>

        <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-3">
            <div className="flex items-center gap-2 font-semibold text-xs text-zinc-900">
              <Grid3X3 className="h-4 w-4 text-amber-600" />
              Tic-Tac-Toe
            </div>
            <p className="mt-1 text-[11px] text-zinc-500">
              Classic 3×3 duel — pass &amp; play or challenge another table.
            </p>
            <div className="mt-2.5 flex gap-2">
              <Button
                size="sm"
                className="flex-1"
                isLoading={creating}
                onClick={() => void startGame("TIC_TAC_TOE", "SAME_TABLE")}
              >
                Same Table
              </Button>
              <Button
                size="sm"
                variant="outline"
                className="flex-1"
                isLoading={creating}
                onClick={() => void startGame("TIC_TAC_TOE", "CROSS_TABLE")}
              >
                <Users className="h-3.5 w-3.5" />
                Cross-Table
              </Button>
            </div>
          </div>

          <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-3">
            <div className="flex items-center gap-2 font-semibold text-xs text-zinc-900">
              <Brain className="h-4 w-4 text-emerald-600" />
              Foodie Trivia &amp; Word Duel
            </div>
            <p className="mt-1 text-[11px] text-zinc-500">
              Test your food knowledge or unscramble culinary words!
            </p>
            <div className="mt-2.5 flex gap-2">
              <Button
                size="sm"
                className="flex-1"
                isLoading={creating}
                onClick={() => void startGame("TRIVIA", "SAME_TABLE")}
              >
                Play Trivia
              </Button>
              <Button
                size="sm"
                variant="outline"
                className="flex-1"
                isLoading={creating}
                onClick={() => void startGame("WORD_DUEL", "SAME_TABLE")}
              >
                Word Duel
              </Button>
            </div>
          </div>
        </div>
      </div>

      {/* Active Trivia Card */}
      {activeTriviaId && (
        <div className="rounded-2xl border-2 border-emerald-300 bg-emerald-50/60 p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs font-bold text-emerald-900">
            <span>
              Foodie Trivia · Question {triviaIdx + 1}/{TRIVIA_QUESTIONS.length}
            </span>
            <span>Score: {triviaScore}</span>
          </div>
          <p className="mt-2 text-sm font-bold text-zinc-900">
            {TRIVIA_QUESTIONS[triviaIdx].q}
          </p>
          <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
            {TRIVIA_QUESTIONS[triviaIdx].options.map((opt, idx) => (
              <button
                key={opt}
                type="button"
                onClick={() => void handleTriviaAnswer(idx)}
                className="rounded-xl border border-emerald-200 bg-white px-3 py-2 text-left text-xs font-semibold text-zinc-800 hover:bg-emerald-100"
              >
                {opt}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Active Word Duel Card */}
      {activeWordId && (
        <form
          onSubmit={handleWordSubmit}
          className="rounded-2xl border-2 border-amber-300 bg-amber-50/60 p-4 shadow-xs"
        >
          <div className="flex items-center justify-between text-xs font-bold text-amber-900">
            <span>
              Word Duel · Puzzle {wordIdx + 1}/{WORD_PUZZLES.length}
            </span>
            <span>Score: {wordScore}</span>
          </div>
          <p className="mt-2 font-mono text-lg font-bold tracking-widest text-zinc-900">
            {WORD_PUZZLES[wordIdx].scrambled}
          </p>
          <p className="mt-1 text-xs text-zinc-600">
            Hint: {WORD_PUZZLES[wordIdx].hint}
          </p>
          <div className="mt-3 flex gap-2">
            <input
              type="text"
              value={wordGuess}
              onChange={(e) => setWordGuess(e.target.value)}
              placeholder="Type unscrambled word..."
              className="flex-1 rounded-xl border border-amber-300 bg-white px-3 py-2 text-xs uppercase outline-none"
            />
            <Button type="submit" size="sm">
              Submit
            </Button>
          </div>
        </form>
      )}

      {/* Cross-Table Open Challenges */}
      {waitingCrossTable.length > 0 && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50/50 p-4">
          <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-amber-900">
            <Sparkles className="h-3.5 w-3.5" />
            Open Cross-Table Challenges
          </h3>
          <div className="mt-2 space-y-2">
            {waitingCrossTable.map((g) => (
              <div
                key={g.id}
                className="flex items-center justify-between rounded-xl border border-amber-200 bg-white px-3 py-2 text-xs"
              >
                <div>
                  <p className="font-bold text-zinc-900">
                    {g.gameType.replaceAll("_", " ")} · Table {g.hostTableNumber}
                  </p>
                  <p className="text-[11px] text-zinc-500">
                    {g.hostTableId === tableId
                      ? "Waiting for another table to join..."
                      : "Tap Join to play against this table!"}
                  </p>
                </div>
                {g.hostTableId !== tableId && (
                  <Button
                    size="sm"
                    isLoading={actingGameId === g.id}
                    onClick={() => void gameAction(g.id, { action: "JOIN" })}
                  >
                    Join Match
                  </Button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* My Table Active / Recent Games (max 3 finished shown outside) */}
      {visibleMyGames.length > 0 && (
        <div className="space-y-3">
          {visibleMyGames.map((g) => {
            const state = (g.state ?? {}) as {
              board?: Array<string | null>;
              turn?: string;
            };
            const board = Array.isArray(state.board) ? state.board : null;

            return (
              <div
                key={g.id}
                className="rounded-2xl border border-zinc-200 bg-white p-4 shadow-xs"
              >
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-xs font-bold text-zinc-900">
                      {g.gameType.replaceAll("_", " ")} ·{" "}
                      {g.mode === "CROSS_TABLE"
                        ? `Table ${g.hostTableNumber} vs ${
                            g.guestTableNumber
                              ? `Table ${g.guestTableNumber}`
                              : "Waiting"
                          }`
                        : `Table ${g.hostTableNumber}`}
                    </p>
                    <p className="text-[11px] text-zinc-500">
                      <TimeAgo date={g.updatedAt} />
                    </p>
                  </div>
                  <span
                    className={cn(
                      "rounded-full px-2.5 py-0.5 text-[10px] font-bold",
                      g.status === "ACTIVE"
                        ? "bg-emerald-100 text-emerald-800"
                        : g.status === "WAITING"
                        ? "bg-amber-100 text-amber-800"
                        : "bg-zinc-100 text-zinc-700"
                    )}
                  >
                    {g.status}
                  </span>
                </div>

                {g.winnerLabel && (
                  <div className="mt-2 flex items-center gap-1.5 rounded-xl bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-900">
                    <Trophy className="h-3.5 w-3.5 text-amber-600" />
                    {g.winnerLabel}
                  </div>
                )}

                {g.gameType === "TIC_TAC_TOE" && board && g.status !== "WAITING" && (
                  <div className="mt-3">
                    {g.status === "ACTIVE" && (
                      <p className="mb-2 text-xs font-semibold text-zinc-600">
                        Current Turn:{" "}
                        <span className="font-bold text-zinc-900">
                          {state.turn ?? "X"}
                        </span>
                      </p>
                    )}
                    <div className="mx-auto grid max-w-[210px] grid-cols-3 gap-2">
                      {board.map((cell, idx) => (
                        <button
                          key={idx}
                          type="button"
                          disabled={
                            g.status !== "ACTIVE" ||
                            cell !== null ||
                            actingGameId === g.id
                          }
                          onClick={() =>
                            void gameAction(g.id, {
                              action: "MOVE",
                              cellIndex: idx,
                            })
                          }
                          className={cn(
                            "flex h-16 items-center justify-center rounded-xl border text-xl font-black transition-colors",
                            cell === "X"
                              ? "border-amber-300 bg-amber-50 text-amber-700"
                              : cell === "O"
                              ? "border-sky-300 bg-sky-50 text-sky-700"
                              : "border-zinc-200 bg-zinc-50 hover:bg-zinc-100"
                          )}
                        >
                          {cell}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
      {/* Full Game History Modal */}
      <Modal
        open={historyOpen}
        onClose={() => setHistoryOpen(false)}
        title={`Table ${tableNumber} Game History`}
        description="All past games played at this table."
      >
        {pastMyGames.length === 0 ? (
          <p className="py-6 text-center text-xs text-zinc-500">
            No completed games yet.
          </p>
        ) : (
          <div className="max-h-[60vh] space-y-2.5 overflow-y-auto pr-1">
            {pastMyGames.map((g) => (
              <div
                key={g.id}
                className="rounded-xl border border-zinc-200 bg-zinc-50 p-3 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="font-bold text-zinc-900">
                    {g.gameType.replaceAll("_", " ")} ·{" "}
                    {g.mode === "CROSS_TABLE"
                      ? `Table ${g.hostTableNumber} vs ${
                          g.guestTableNumber
                            ? `Table ${g.guestTableNumber}`
                            : "Open"
                        }`
                      : `Table ${g.hostTableNumber}`}
                  </p>
                  <span className="rounded-full bg-zinc-200/70 px-2 py-0.5 text-[10px] font-semibold text-zinc-700">
                    {g.status}
                  </span>
                </div>
                {g.winnerLabel && (
                  <p className="mt-1.5 inline-flex items-center gap-1 font-semibold text-amber-800">
                    <Trophy className="h-3 w-3 text-amber-600" />
                    {g.winnerLabel}
                  </p>
                )}
                <p className="mt-1 text-[11px] text-zinc-500">
                  <TimeAgo date={g.updatedAt} />
                </p>
              </div>
            ))}
          </div>
        )}
      </Modal>
    </div>
  );
}

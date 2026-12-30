export interface LevelRule {
  id: string;
  rank: number;
  minSpend: number;
  minOrders: number;
  minPoints: number;
  isActive: boolean;
}

export interface MemberStats {
  spend: number;
  orders: number;
  points: number;
}

const NEEDS = [["spend", "minSpend"], ["orders", "minOrders"], ["points", "minPoints"]] as const;

/** A requirement left at zero is not asked for. A level that asks for nothing is open to everyone. */
export function qualifies(level: LevelRule, stats: MemberStats, match: "ANY" | "ALL") {
  const asked = NEEDS.filter(([, need]) => level[need] > 0);
  if (!asked.length) return true;
  const met = asked.filter(([have, need]) => stats[have] >= level[need]).length;
  return match === "ALL" ? met === asked.length : met > 0;
}

/** The highest level whose own rules are met. Failing a lower level does not block a higher one. */
export const levelFor = <L extends LevelRule>(levels: L[], stats: MemberStats, match: "ANY" | "ALL"): L | null =>
  levels.filter((level) => level.isActive && qualifies(level, stats, match)).sort((a, b) => b.rank - a.rank)[0] ?? null;

export function nextLevel<L extends LevelRule>(levels: L[], currentRank: number, stats: MemberStats, match: "ANY" | "ALL") {
  const next = levels.filter((level) => level.isActive && level.rank > currentRank).sort((a, b) => a.rank - b.rank)[0];
  if (!next) return null;
  const parts = NEEDS.filter(([, need]) => next[need] > 0).map(([have, need]) => ({
    kind: have, have: stats[have], need: next[need], done: Math.min(1, stats[have] / next[need]),
  }));
  const done = !parts.length ? 1 : match === "ALL" ? Math.min(...parts.map((p) => p.done)) : Math.max(...parts.map((p) => p.done));
  return { level: next, parts, percent: Math.floor(done * 100) };
}

export interface StandingInput<L extends LevelRule> {
  levels: L[];
  stats: MemberStats;
  current: L | null;
  until: Date | null;
  locked: boolean;
  now: Date;
  rules: { match: "ANY" | "ALL"; downgrade: boolean; graceDays: number };
  /** An order that counted was refunded, so a level it earned is checked again at once. */
  refunded?: boolean;
}

/** Upgrades happen immediately. A level is only lost after its validity and grace period. */
export function standing<L extends LevelRule>(input: StandingInput<L>): { level: L | null; change: "UPGRADED" | "DOWNGRADED" | "RENEWED" | null } {
  const { levels, stats, current, until, now, rules } = input;
  const earned = levelFor(levels, stats, rules.match);
  const ranks = [current?.rank ?? -Infinity, earned?.rank ?? -Infinity];
  if (ranks[1] > ranks[0]) return { level: earned, change: "UPGRADED" };
  const ended = !!until && now.getTime() > until.getTime() + rules.graceDays * 86_400_000;
  if (ranks[1] === ranks[0]) return { level: current, change: current && until && now > until ? "RENEWED" : null };
  if (input.locked && !ended) return { level: current, change: null };
  if (rules.downgrade && (ended || (input.refunded && !input.locked))) return { level: earned, change: "DOWNGRADED" };
  return { level: current, change: null };
}

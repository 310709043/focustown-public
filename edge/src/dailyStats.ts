/**
 * Daily usage trend for the admin console. Aggregate and PII-free: running
 * funnel counters per day (stored in `lbt_daily_stats`, migration 0003 +
 * 0009), merged at read time with reports and feedback counts derived from
 * their own tables.
 *
 * Everything is bucketed by UTC day so the series line up; the admin
 * console labels the view accordingly. Counters only — no guest codes,
 * nicknames, IPs or chat content ever reach this table.
 */

function utcDay(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10); // YYYY-MM-DD
}

/** One funnel step, counted once per server-side event in src/town.ts. */
export type FunnelEvent =
  | "enter"
  | "queue_start"
  | "match_regular"
  | "match_companion"
  | "wait_abandon"
  | "chat_7min"
  | "extend_both"
  | "rematch";

/** Waited-time bucket column suffix for a wait_abandon. */
export function waitAbandonBucket(waitedMs: number): "lt30" | "30_60" | "60_180" | "gt180" {
  if (waitedMs < 30_000) return "lt30";
  if (waitedMs < 60_000) return "30_60";
  if (waitedMs < 180_000) return "60_180";
  return "gt180";
}

const COLUMNS: Record<FunnelEvent, string[]> = {
  enter: ["enters"],
  queue_start: ["queue_starts"],
  // A match is also a conversation started: keep the original
  // `conversations` series counting every human conversation (companion
  // included) so the long trend stays comparable.
  match_regular: ["matches_regular", "conversations"],
  match_companion: ["matches_companion", "conversations"],
  wait_abandon: ["wait_abandons"],
  chat_7min: ["chats_7min"],
  extend_both: ["extensions_both"],
  rematch: ["rematches"],
};

/**
 * +1 to today's counter(s) for one funnel event. `waitedMs` is required for
 * wait_abandon so the waited-time bucket column is bumped in the same write.
 */
export async function recordFunnel(
  db: D1Database,
  event: FunnelEvent,
  nowMs: number,
  waitedMs?: number,
): Promise<void> {
  const columns = [...COLUMNS[event]];
  if (event === "wait_abandon") columns.push(`wait_abandon_${waitAbandonBucket(waitedMs ?? 0)}`);
  const insert = columns.map(() => "1").join(", ");
  const update = columns.map((c) => `${c} = ${c} + 1`).join(", ");
  await db
    .prepare(
      `INSERT INTO lbt_daily_stats (date, ${columns.join(", ")}) VALUES (?, ${insert})
       ON CONFLICT(date) DO UPDATE SET ${update}`,
    )
    .bind(utcDay(nowMs))
    .run();
}

export interface DailyTrend {
  date: string;
  conversations: number;
  enters: number;
  queueStarts: number;
  matchesRegular: number;
  matchesCompanion: number;
  waitAbandons: number;
  waitAbandonLt30: number;
  waitAbandon30To60: number;
  waitAbandon60To180: number;
  waitAbandonGt180: number;
  chats7min: number;
  extensionsBoth: number;
  rematches: number;
  reports: number;
  feedback: number;
}

const ZERO: Omit<DailyTrend, "date"> = {
  conversations: 0, enters: 0, queueStarts: 0, matchesRegular: 0, matchesCompanion: 0,
  waitAbandons: 0, waitAbandonLt30: 0, waitAbandon30To60: 0, waitAbandon60To180: 0,
  waitAbandonGt180: 0, chats7min: 0, extensionsBoth: 0, rematches: 0, reports: 0, feedback: 0,
};

/**
 * One row per day for the last `days` (clamped 1..90), most recent last, with
 * no gaps. Funnel counters come from `lbt_daily_stats`; reports and feedback
 * are counted from their live tables (both within retention for a 30-day
 * window).
 */
export async function listDailyTrends(db: D1Database, nowMs: number, days: number): Promise<DailyTrend[]> {
  const span = Math.min(90, Math.max(1, Math.floor(days) || 30));
  const since = utcDay(nowMs - (span - 1) * 86_400_000);
  const [stats, reports, feedback] = await Promise.all([
    db.prepare(
      `SELECT date, conversations, enters, queue_starts AS queueStarts,
              matches_regular AS matchesRegular, matches_companion AS matchesCompanion,
              wait_abandons AS waitAbandons, wait_abandon_lt30 AS waitAbandonLt30,
              wait_abandon_30_60 AS waitAbandon30To60, wait_abandon_60_180 AS waitAbandon60To180,
              wait_abandon_gt180 AS waitAbandonGt180, chats_7min AS chats7min,
              extensions_both AS extensionsBoth, rematches
       FROM lbt_daily_stats WHERE date >= ?`,
    ).bind(since).all(),
    db.prepare(`SELECT substr(created_at, 1, 10) AS date, COUNT(*) AS n FROM lbt_reports WHERE created_at >= ? GROUP BY date`).bind(since).all(),
    db.prepare(`SELECT substr(created_at, 1, 10) AS date, COUNT(*) AS n FROM lbt_feedback WHERE created_at >= ? GROUP BY date`).bind(since).all(),
  ]);

  const byDate = new Map<string, DailyTrend>();
  const row = (d: string): DailyTrend => {
    let r = byDate.get(d);
    if (!r) { r = { date: d, ...ZERO }; byDate.set(d, r); }
    return r;
  };
  for (const r of stats.results as (Omit<DailyTrend, "reports" | "feedback">)[]) {
    Object.assign(row(r.date), r);
  }
  for (const r of reports.results as { date: string; n: number }[]) row(r.date).reports = r.n;
  for (const r of feedback.results as { date: string; n: number }[]) row(r.date).feedback = r.n;

  const out: DailyTrend[] = [];
  for (let i = span - 1; i >= 0; i--) {
    const d = utcDay(nowMs - i * 86_400_000);
    out.push(byDate.get(d) ?? { date: d, ...ZERO });
  }
  return out;
}

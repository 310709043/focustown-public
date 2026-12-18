/**
 * Funnel counters: waited-time buckets and the event → column mapping.
 * The SQL itself runs against real D1 in admin.test.ts (trends API).
 */
import { describe, expect, test } from "vitest";

import { recordFunnel, waitAbandonBucket } from "../src/dailyStats";

describe("waitAbandonBucket", () => {
  test("splits at 30s / 60s / 3min", () => {
    expect(waitAbandonBucket(0)).toBe("lt30");
    expect(waitAbandonBucket(29_999)).toBe("lt30");
    expect(waitAbandonBucket(30_000)).toBe("30_60");
    expect(waitAbandonBucket(59_999)).toBe("30_60");
    expect(waitAbandonBucket(60_000)).toBe("60_180");
    expect(waitAbandonBucket(179_999)).toBe("60_180");
    expect(waitAbandonBucket(180_000)).toBe("gt180");
    expect(waitAbandonBucket(3_600_000)).toBe("gt180");
  });
});

/** Captures the prepared SQL instead of touching a database. */
function fakeDb() {
  const calls: { sql: string; binds: unknown[] }[] = [];
  const db = {
    prepare(sql: string) {
      return {
        bind(...binds: unknown[]) {
          calls.push({ sql, binds });
          return { run: async () => ({}) };
        },
      };
    },
  } as unknown as D1Database;
  return { db, calls };
}

const NOW = Date.UTC(2026, 11, 18, 13, 0); // 2026-12-18 UTC

describe("recordFunnel", () => {
  test("a regular match also bumps the conversations series", async () => {
    const { db, calls } = fakeDb();
    await recordFunnel(db, "match_regular", NOW);
    expect(calls).toHaveLength(1);
    expect(calls[0]?.sql).toContain("(date, matches_regular, conversations)");
    expect(calls[0]?.sql).toContain("matches_regular = matches_regular + 1");
    expect(calls[0]?.sql).toContain("conversations = conversations + 1");
    expect(calls[0]?.binds).toEqual(["2026-12-18"]);
  });

  test("a companion match is counted apart from regular matches", async () => {
    const { db, calls } = fakeDb();
    await recordFunnel(db, "match_companion", NOW);
    expect(calls[0]?.sql).toContain("(date, matches_companion, conversations)");
    expect(calls[0]?.sql).not.toContain("matches_regular");
  });

  test("wait_abandon bumps the total and its waited-time bucket together", async () => {
    const { db, calls } = fakeDb();
    await recordFunnel(db, "wait_abandon", NOW, 45_000);
    expect(calls[0]?.sql).toContain("(date, wait_abandons, wait_abandon_30_60)");
    expect(calls[0]?.sql).toContain("wait_abandon_30_60 = wait_abandon_30_60 + 1");
  });

  test("plain steps bump only their own column", async () => {
    const { db, calls } = fakeDb();
    await recordFunnel(db, "enter", NOW);
    await recordFunnel(db, "queue_start", NOW);
    await recordFunnel(db, "chat_7min", NOW);
    await recordFunnel(db, "extend_both", NOW);
    await recordFunnel(db, "rematch", NOW);
    expect(calls.map((c) => c.sql.match(/\(date, ([a-z0-9_]+)\)/)?.[1])).toEqual([
      "enters", "queue_starts", "chats_7min", "extensions_both", "rematches",
    ]);
  });
});

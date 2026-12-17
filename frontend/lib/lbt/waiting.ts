/**
 * Waiting-room pacing: how long someone has been waiting, and which gentle
 * stage hint to show. The hints never promise a match or a wait time —
 * pairing needs another real person to be waiting too.
 */
export type WaitStage = "early" | "halfMinute" | "minute" | "long";

export const WAIT_STAGE_MS = {
  halfMinute: 30_000,
  minute: 60_000,
  long: 180_000,
} as const;

export function waitStage(elapsedMs: number): WaitStage {
  if (elapsedMs >= WAIT_STAGE_MS.long) return "long";
  if (elapsedMs >= WAIT_STAGE_MS.minute) return "minute";
  if (elapsedMs >= WAIT_STAGE_MS.halfMinute) return "halfMinute";
  return "early";
}

/** Elapsed wait as m:ss (hours fold into the minutes; waits are short). */
export function formatWaited(elapsedMs: number): string {
  const totalSeconds = Math.max(0, Math.floor(elapsedMs / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

import { describe, expect, test } from "vitest";

import { formatWaited, waitStage } from "@/lib/lbt/waiting";

describe("waitStage", () => {
  test("stages turn at 30s, 1min and 3min", () => {
    expect(waitStage(0)).toBe("early");
    expect(waitStage(29_999)).toBe("early");
    expect(waitStage(30_000)).toBe("halfMinute");
    expect(waitStage(59_999)).toBe("halfMinute");
    expect(waitStage(60_000)).toBe("minute");
    expect(waitStage(179_999)).toBe("minute");
    expect(waitStage(180_000)).toBe("long");
    expect(waitStage(600_000)).toBe("long");
  });
});

describe("formatWaited", () => {
  test("formats m:ss and never goes negative", () => {
    expect(formatWaited(0)).toBe("0:00");
    expect(formatWaited(7_400)).toBe("0:07");
    expect(formatWaited(65_000)).toBe("1:05");
    expect(formatWaited(180_000)).toBe("3:00");
    expect(formatWaited(-5_000)).toBe("0:00");
  });
});
